import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import { replyToEmail } from "@/lib/connectors/instantly/client";
import { z } from "zod";

/**
 * Zod schema for the reply request body.
 * Strict: rejects unknown keys to avoid accidental data leaks.
 */
const replyBodySchema = z.object({
  replyToUuid: z.string().min(1, "replyToUuid is required"),
  eaccount: z.string().email("eaccount must be a valid email"),
  body: z.string().min(1, "Reply body is required").max(50_000, "Reply body too long"),
  subject: z.string().min(1, "Subject is required").max(500, "Subject too long"),
  recipientEmail: z.string().email("recipientEmail must be a valid email"),
}).strict();

/**
 * POST /api/email/inbox/reply — send a reply via Instantly.
 *
 * THIS IS A REAL OUTBOUND ACTION (CLAUDE.md rules 5 and 8).
 *
 * Safety:
 *  - Auth: requireAdmin — only admins can send.
 *  - Input validated with Zod (strict, rejects unknown keys).
 *  - Logs the action to activity_logs: who sent it, which inbox, to whom.
 *  - Frontend must show a confirmation dialog before calling this.
 *  - In tests, this must be mocked — never send real emails.
 *
 * Auto-CCs founders@magnihq.com per rebuild-spec 4.4.
 *
 * Source: https://developer.instantly.ai/api-reference/email/reply-to-an-email (2026-11-30)
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  // Parse and validate body
  let parsed;
  try {
    const raw = await req.json();
    parsed = replyBodySchema.parse(raw);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", code: "VALIDATION_ERROR", details: err.issues },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Fetch the Instantly API key
  let connector;
  try {
    connector = await prisma.connector.findUnique({
      where: { connectorType: "instantly" },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to read connector configuration" },
      { status: 500 },
    );
  }

  if (!connector || connector.status !== "CONNECTED") {
    return NextResponse.json(
      { error: "Instantly is not connected.", code: "NOT_CONNECTED" },
      { status: 503 },
    );
  }

  if (!connector.apiKey || connector.apiKey === DECRYPTION_FAILED) {
    return NextResponse.json(
      { error: "Instantly API key could not be decrypted. Reconnect the integration.", code: "DECRYPTION_FAILED" },
      { status: 503 },
    );
  }

  const apiKey = connector.apiKey;
  const userEmail = session!.user.email ?? "unknown";

  try {
    // Send the reply via Instantly.
    // Auto-CC founders@magnihq.com per rebuild-spec 4.4.
    const result = await replyToEmail(apiKey, {
      reply_to_uuid: parsed.replyToUuid,
      eaccount: parsed.eaccount,
      subject: parsed.subject,
      body: { html: parsed.body },
      cc_address_email_list: "founders@magnihq.com,jerry.zhu@magnihq.com",
    });

    // Audit log: who sent it, which inbox, to whom, reply ID.
    // Never log the full email body (CLAUDE.md 6 PII, 11 observability).
    await prisma.activityLog.create({
      data: {
        userId: session!.user.id,
        action: "INSTANTLY_REPLY",
        entityType: "InstantlyEmail",
        entityId: parsed.replyToUuid,
        metadata: {
          eaccount: parsed.eaccount,
          recipientEmail: parsed.recipientEmail,
          subject: parsed.subject,
          draftedBy: userEmail,
          replyId: result.id ?? null,
        },
      },
    });

    return NextResponse.json({
      success: true,
      replyId: result.id ?? null,
    });
  } catch (err) {
    // Log the failure without leaking internals
    console.error("Instantly reply error:", {
      action: "INSTANTLY_REPLY",
      userId: session!.user.id,
      replyToUuid: parsed.replyToUuid,
      error: err instanceof Error ? err.message : "Unknown error",
    });

    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send reply" },
      { status: 502 },
    );
  }
}
