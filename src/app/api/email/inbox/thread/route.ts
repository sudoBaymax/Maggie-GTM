import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import { getEmailThread } from "@/lib/connectors/instantly/client";

/**
 * GET /api/email/inbox/thread?thread_id=X — fetch all emails in a thread.
 *
 * Auth: requireAuth (read-only).
 * Source: https://developer.instantly.ai/api-reference/email/list-email (2026-11-30)
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAuth();
  if (error) return error;

  const url = new URL(req.url);
  const threadId = url.searchParams.get("thread_id");

  if (!threadId || typeof threadId !== "string" || threadId.trim() === "") {
    return NextResponse.json(
      { error: "thread_id query parameter is required", code: "MISSING_THREAD_ID" },
      { status: 400 },
    );
  }

  // Fetch the Instantly API key from the connector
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

  try {
    const emails = await getEmailThread(connector.apiKey, threadId.trim());

    return NextResponse.json({
      emails,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch thread" },
      { status: 502 },
    );
  }
}
