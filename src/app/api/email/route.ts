import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import {
  listCampaigns,
  getCampaignAnalytics,
  listAccounts,
} from "@/lib/connectors/instantly/client";
import type { Campaign, CampaignAnalytics, Account } from "@/lib/connectors/instantly/types";

/** Warmup campaigns inflate stats and must be excluded (rebuild-spec 4.2). */
function isWarmupCampaign(c: Campaign): boolean {
  return typeof c.name === "string" && c.name.startsWith("Warmup");
}

/**
 * GET /api/email — headline numbers + account/inbox data for the Email page.
 *
 * Returns:
 *  - campaigns: non-warmup campaigns with merged analytics
 *  - totals: aggregate headline numbers (bounce rate, reply rate, etc.)
 *  - accounts: inbox list with domain grouping data
 *  - errors: per-section error messages (partial failure is OK)
 */
export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  // Fetch the Instantly connector key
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
  const errors: Record<string, string> = {};

  // Fetch campaigns, analytics, and accounts in parallel
  const [campaignsResult, analyticsResult, accountsResult] = await Promise.allSettled([
    listCampaigns(apiKey),
    getCampaignAnalytics(apiKey),
    listAccounts(apiKey),
  ]);

  const allCampaigns: Campaign[] =
    campaignsResult.status === "fulfilled" ? campaignsResult.value : [];
  if (campaignsResult.status === "rejected") {
    errors.campaigns = campaignsResult.reason?.message ?? "Failed to fetch campaigns";
  }

  const allAnalytics: CampaignAnalytics[] =
    analyticsResult.status === "fulfilled" ? analyticsResult.value : [];
  if (analyticsResult.status === "rejected") {
    errors.analytics = analyticsResult.reason?.message ?? "Failed to fetch analytics";
  }

  const accounts: Account[] =
    accountsResult.status === "fulfilled" ? accountsResult.value : [];
  if (accountsResult.status === "rejected") {
    errors.accounts = accountsResult.reason?.message ?? "Failed to fetch accounts";
  }

  // Filter out warmup campaigns
  const campaigns = allCampaigns.filter((c) => !isWarmupCampaign(c));
  const campaignIds = new Set(campaigns.map((c) => c.id).filter(Boolean));

  // Merge analytics, keeping only non-warmup
  const analyticsById = new Map(
    allAnalytics
      .filter((a) => a.campaign_id && campaignIds.has(a.campaign_id))
      .map((a) => [a.campaign_id, a]),
  );

  // Compute totals across non-warmup campaigns
  let totalSent = 0;
  let totalContacted = 0;
  let totalBounced = 0;
  let totalReplies = 0;
  let totalAutoReplies = 0;
  let totalOpportunities = 0;

  for (const a of analyticsById.values()) {
    totalSent += a.emails_sent_count ?? 0;
    totalContacted += a.contacted_count ?? 0;
    totalBounced += a.bounced_count ?? 0;
    totalReplies += a.reply_count_unique ?? 0;
    totalAutoReplies += a.reply_count_automatic_unique ?? 0;
    totalOpportunities += a.total_opportunities ?? 0;
  }

  // "Positive reply rate" uses opportunities as a proxy for interested leads
  const realReplies = totalReplies - totalAutoReplies;

  const totals = {
    sent: totalSent,
    contacted: totalContacted,
    bounced: totalBounced,
    bounceRate: totalContacted > 0 ? (totalBounced / totalContacted) * 100 : 0,
    replies: realReplies >= 0 ? realReplies : 0,
    replyRate: totalContacted > 0 && realReplies >= 0 ? (realReplies / totalContacted) * 100 : 0,
    positiveReplies: totalOpportunities,
    positiveReplyRate: totalContacted > 0 ? (totalOpportunities / totalContacted) * 100 : 0,
    inboxCount: accounts.length,
    domainCount: new Set(
      accounts.map((a) => a.email?.split("@")[1]).filter(Boolean),
    ).size,
    // Healthy = status is not an error state. The Instantly account status varies;
    // we consider it healthy if status is not explicitly an error/paused string.
    inboxesHealthy: accounts.filter((a) => {
      const s = String(a.status ?? "").toLowerCase();
      return s !== "error" && s !== "paused" && s !== "suspended" && s !== "disabled";
    }).length,
  };

  // Build campaigns list with merged analytics for the frontend
  const campaignsWithStats = campaigns
    .filter((c) => c.id) // skip campaigns without an ID
    .map((c) => {
      const stats = analyticsById.get(c.id!);
      return {
        id: c.id!,
        name: c.name ?? "Untitled",
        status: c.status,
        sent: stats?.emails_sent_count ?? 0,
        contacted: stats?.contacted_count ?? 0,
        bounced: stats?.bounced_count ?? 0,
        replies: (stats?.reply_count_unique ?? 0) - (stats?.reply_count_automatic_unique ?? 0),
        opportunities: stats?.total_opportunities ?? 0,
      };
    });

  return NextResponse.json({
    campaigns: campaignsWithStats,
    totals,
    accounts: accounts
      .filter((a) => a.email) // skip accounts without an email (shouldn't happen but be safe)
      .map((a) => ({
        email: a.email!,
        status: a.status,
        warmupStatus: a.warmup_status,
        warmupEnabled: a.warmup_enabled,
        dailyLimit: a.daily_limit,
      })),
    errors: Object.keys(errors).length > 0 ? errors : undefined,
    fetchedAt: new Date().toISOString(),
  });
}
