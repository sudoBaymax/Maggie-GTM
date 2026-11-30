import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import {
  listCampaigns,
  getCampaignAnalytics,
  getDailyCampaignAnalytics,
  listAccounts,
} from "@/lib/connectors/instantly/client";
import type { Campaign, CampaignAnalytics, Account } from "@/lib/connectors/instantly/types";

/**
 * GET /api/email — headline numbers + account/inbox data for the Email page.
 *
 * Query params:
 *  - start_date: YYYY-MM-DD (for daily analytics date filtering)
 *  - end_date: YYYY-MM-DD
 *
 * Returns all campaigns (warmup flagged, not hidden) so the frontend can
 * toggle them with a campaign selector.
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAuth();
  if (error) return error;

  const url = new URL(req.url);
  const startDate = url.searchParams.get("start_date") || undefined;
  const endDate = url.searchParams.get("end_date") || undefined;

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

  // Fetch campaigns, analytics (all-time + daily), and accounts in parallel
  const [campaignsResult, analyticsResult, dailyResult, accountsResult] = await Promise.allSettled([
    listCampaigns(apiKey),
    getCampaignAnalytics(apiKey),
    getDailyCampaignAnalytics(apiKey, { start_date: startDate, end_date: endDate }),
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

  const dailyAnalytics = dailyResult.status === "fulfilled" ? dailyResult.value : [];
  if (dailyResult.status === "rejected") {
    errors.daily = dailyResult.reason?.message ?? "Failed to fetch daily analytics";
  }

  const accounts: Account[] =
    accountsResult.status === "fulfilled" ? accountsResult.value : [];
  if (accountsResult.status === "rejected") {
    errors.accounts = accountsResult.reason?.message ?? "Failed to fetch accounts";
  }

  // Build a map of analytics by campaign_id
  const analyticsById = new Map(
    allAnalytics
      .filter((a) => a.campaign_id)
      .map((a) => [a.campaign_id, a]),
  );

  // Extract inboxes from campaign email_list as fallback when accounts API returns empty
  const inboxEmails = new Set<string>();
  if (accounts.length > 0) {
    for (const a of accounts) {
      if (a.email) inboxEmails.add(a.email);
    }
  } else {
    // Fallback: extract from campaign email_list fields
    for (const c of allCampaigns) {
      const list = (c as Record<string, unknown>).email_list;
      if (Array.isArray(list)) {
        for (const email of list) {
          if (typeof email === "string") inboxEmails.add(email);
        }
      }
    }
  }

  const domainSet = new Set(
    Array.from(inboxEmails).map((e) => e.split("@")[1]).filter(Boolean),
  );

  // Build daily totals (date-filtered) if daily data is available
  let dailySent = 0;
  let dailyContacted = 0;
  const dailyBounced = 0; // daily analytics may not have bounced; fall back to all-time
  let dailyReplies = 0;
  let dailyAutoReplies = 0;
  let dailyOpportunities = 0;
  const hasDailyData = dailyAnalytics.length > 0;

  for (const d of dailyAnalytics) {
    dailySent += d.sent ?? 0;
    dailyContacted += d.contacted ?? 0;
    dailyReplies += d.unique_replies ?? 0;
    dailyAutoReplies += d.unique_replies_automatic ?? 0;
    dailyOpportunities += d.unique_opportunities ?? d.opportunities ?? 0;
  }

  // All-time totals (always computed for fallback and campaign cards)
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

  // Use daily data for headline numbers when date filter is active, otherwise all-time
  const sent = hasDailyData ? dailySent : totalSent;
  const contacted = hasDailyData ? dailyContacted : totalContacted;
  const bounced = hasDailyData ? dailyBounced : totalBounced;
  const realReplies = hasDailyData
    ? Math.max(0, dailyReplies - dailyAutoReplies)
    : Math.max(0, totalReplies - totalAutoReplies);
  const opportunities = hasDailyData ? dailyOpportunities : totalOpportunities;

  // If daily data doesn't have bounce info, use all-time bounce rate
  const bouncedForRate = bounced > 0 ? bounced : totalBounced;
  const contactedForBounce = bounced > 0 ? contacted : totalContacted;

  const totals = {
    sent,
    contacted,
    bounced: bouncedForRate,
    bounceRate: contactedForBounce > 0 ? (bouncedForRate / contactedForBounce) * 100 : 0,
    replies: realReplies,
    replyRate: contacted > 0 ? (realReplies / contacted) * 100 : 0,
    positiveReplies: opportunities,
    positiveReplyRate: contacted > 0 ? (opportunities / contacted) * 100 : 0,
    inboxCount: inboxEmails.size,
    domainCount: domainSet.size,
    inboxesHealthy: accounts.filter((a) => {
      const s = String(a.status ?? "").toLowerCase();
      return s !== "error" && s !== "paused" && s !== "suspended" && s !== "disabled";
    }).length,
    hasDailyData,
  };

  // Build campaigns list — ALL campaigns, flagged as warmup or not
  const campaignsWithStats = allCampaigns
    .filter((c) => c.id)
    .map((c) => {
      const stats = analyticsById.get(c.id!);
      const isWarmup = typeof c.name === "string" && c.name.startsWith("Warmup");
      return {
        id: c.id!,
        name: c.name ?? "Untitled",
        status: c.status,
        isWarmup,
        sent: stats?.emails_sent_count ?? 0,
        contacted: stats?.contacted_count ?? 0,
        bounced: stats?.bounced_count ?? 0,
        replies: Math.max(0, (stats?.reply_count_unique ?? 0) - (stats?.reply_count_automatic_unique ?? 0)),
        opportunities: stats?.total_opportunities ?? 0,
      };
    });

  // Build account/inbox list — from API or fallback from campaign email_list
  const accountList = accounts.length > 0
    ? accounts.filter((a) => a.email).map((a) => ({
        email: a.email!,
        status: a.status,
        warmupStatus: a.warmup_status,
        warmupEnabled: a.warmup_enabled,
        dailyLimit: a.daily_limit,
      }))
    : Array.from(inboxEmails).map((email) => ({
        email,
        status: "unknown" as unknown,
        warmupStatus: null as unknown,
        warmupEnabled: null as unknown,
        dailyLimit: null as unknown,
      }));

  return NextResponse.json({
    campaigns: campaignsWithStats,
    totals,
    accounts: accountList,
    errors: Object.keys(errors).length > 0 ? errors : undefined,
    fetchedAt: new Date().toISOString(),
  });
}
