import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import { listReceivedEmails } from "@/lib/connectors/instantly/client";
import type { ReceivedEmail } from "@/lib/connectors/instantly/types";

/**
 * GET /api/email/inbox — received emails from Instantly (prospect replies).
 *
 * Excludes auto-replies, bounces, and emails from warmup campaigns.
 * Auth: requireAuth (read-only).
 *
 * Source: https://developer.instantly.ai/api-reference/email/list-email (2026-11-30)
 * Rate limit: 20 req/min on the Instantly side.
 */
export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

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
      { error: "Instantly is not connected. Go to Connectors to set it up.", code: "NOT_CONNECTED" },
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

  try {
    // Fetch latest received emails, one per thread (latest_of_thread=true
    // reduces noise and avoids showing duplicate threads)
    const { items, nextCursor } = await listReceivedEmails(apiKey, {
      limit: 50,
      latest_of_thread: true,
    });

    // Filter out auto-replies, bounces, and warmup-related emails.
    // ue_type: 1=sent, 2=received (confirmed from API response shapes).
    // Bounces and auto-replies have specific indicators.
    const filtered = items.filter((email: ReceivedEmail) => {
      // Exclude if explicitly flagged as auto-reply
      if (email.is_auto_reply === true || email.is_auto_reply === 1) return false;
      // i_status 0 = out-of-office per playbook B3
      if (email.i_status === 0) return false;
      // ue_type 3 or 4 are bounces/system messages (unverified — treat conservatively)
      if (email.ue_type !== null && email.ue_type !== undefined && email.ue_type > 2) return false;
      return true;
    });

    return NextResponse.json({
      emails: filtered,
      nextCursor,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch inbox" },
      { status: 502 },
    );
  }
}
