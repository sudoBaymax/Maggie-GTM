import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import {
  listCampaigns,
  getCampaignSendingStatus,
} from "@/lib/connectors/instantly/client";

/** Warmup campaigns are excluded from summaries (rebuild-spec 4.1). */
function isWarmupName(name: string | undefined): boolean {
  return typeof name === "string" && name.startsWith("Warmup");
}

/**
 * GET /api/email/summary — AI summaries for each non-warmup campaign.
 *
 * This calls Instantly's sending-status endpoint per campaign, which can be
 * slow if there are many campaigns. The page fetches this in parallel with
 * the main /api/email route so the headline numbers appear first.
 */
export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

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

  // First, list campaigns to get IDs (excluding warmup)
  let campaigns;
  try {
    const all = await listCampaigns(apiKey);
    campaigns = all.filter((c) => !isWarmupName(c.name) && c.id);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch campaigns" },
      { status: 502 },
    );
  }

  if (campaigns.length === 0) {
    return NextResponse.json({ summaries: [] });
  }

  // Fetch sending status for each campaign in parallel
  // c.id is guaranteed truthy by the filter above
  const results = await Promise.allSettled(
    campaigns.map((c) => getCampaignSendingStatus(apiKey, c.id as string)),
  );

  const summaries = campaigns.map((c, i) => {
    const r = results[i];
    if (r.status === "fulfilled" && r.value.summary) {
      return {
        campaignId: c.id,
        campaignName: c.name,
        status: r.value.summary.status ?? null,
        statusMessage: r.value.summary.status_message ?? null,
        aiSummary: r.value.summary.ai_summary ?? null,
      };
    }
    return {
      campaignId: c.id,
      campaignName: c.name,
      status: null,
      statusMessage: null,
      aiSummary: null,
      error: r.status === "rejected" ? (r.reason?.message ?? "Unknown error") : null,
    };
  });

  return NextResponse.json({
    summaries,
    fetchedAt: new Date().toISOString(),
  });
}
