import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import {
  getDailyCampaignAnalytics,
  getCampaignStepAnalytics,
  getAccountDailyAnalytics,
  getWarmupAnalytics,
  getCampaignAnalytics,
  listAccounts,
} from "@/lib/connectors/instantly/client";

/**
 * GET /api/email/analytics — advanced analytics for the Email page.
 *
 * Returns daily trends, per-step/variant stats, per-inbox per-day stats,
 * warmup data, and lead supply. Each section fetched independently so a
 * partial failure returns what succeeded.
 *
 * Query params:
 *  - start_date: YYYY-MM-DD (required)
 *  - end_date: YYYY-MM-DD (required)
 *
 * Auth: requireAuth (read-only).
 * Source endpoints verified: https://developer.instantly.ai/api-reference/groups/analytics (2026-11-30)
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAuth();
  if (error) return error;

  const url = new URL(req.url);
  const startDate = url.searchParams.get("start_date");
  const endDate = url.searchParams.get("end_date");

  // Validate date params
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  if (!startDate || !DATE_RE.test(startDate)) {
    return NextResponse.json(
      { error: "start_date is required and must be YYYY-MM-DD", code: "INVALID_DATE" },
      { status: 400 },
    );
  }
  if (!endDate || !DATE_RE.test(endDate)) {
    return NextResponse.json(
      { error: "end_date is required and must be YYYY-MM-DD", code: "INVALID_DATE" },
      { status: 400 },
    );
  }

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

  // Fetch all analytics data in parallel — partial failures are OK
  const [dailyResult, stepsResult, accountDailyResult, accountsResult, campaignAnalyticsResult] =
    await Promise.allSettled([
      getDailyCampaignAnalytics(apiKey, { start_date: startDate, end_date: endDate }),
      getCampaignStepAnalytics(apiKey, { start_date: startDate, end_date: endDate }),
      getAccountDailyAnalytics(apiKey, { start_date: startDate, end_date: endDate }),
      listAccounts(apiKey),
      getCampaignAnalytics(apiKey),
    ]);

  // --- Daily trends ---
  const dailyTrends = dailyResult.status === "fulfilled" ? dailyResult.value : [];
  if (dailyResult.status === "rejected") {
    errors.dailyTrends = dailyResult.reason?.message ?? "Failed to fetch daily trends";
  }

  // --- Per-step/variant stats ---
  const stepStats = stepsResult.status === "fulfilled" ? stepsResult.value : [];
  if (stepsResult.status === "rejected") {
    errors.stepStats = stepsResult.reason?.message ?? "Failed to fetch step analytics";
  }

  // --- Per-account per-day stats ---
  const accountDaily = accountDailyResult.status === "fulfilled" ? accountDailyResult.value : [];
  if (accountDailyResult.status === "rejected") {
    errors.accountDaily = accountDailyResult.reason?.message ?? "Failed to fetch account daily analytics";
  }

  // --- Accounts list (needed for warmup) ---
  const accounts = accountsResult.status === "fulfilled" ? accountsResult.value : [];
  if (accountsResult.status === "rejected") {
    errors.accounts = accountsResult.reason?.message ?? "Failed to fetch accounts";
  }

  // --- Campaign analytics (for lead supply) ---
  const campaignAnalytics = campaignAnalyticsResult.status === "fulfilled" ? campaignAnalyticsResult.value : [];
  if (campaignAnalyticsResult.status === "rejected") {
    errors.campaignAnalytics = campaignAnalyticsResult.reason?.message ?? "Failed to fetch campaign analytics";
  }

  // --- Warmup stats (depends on accounts list) ---
  const warmup: Record<string, {
    sent: number;
    received: number;
    landed_inbox: number;
    landed_spam: number;
    health_score: number | null;
    health_score_label: string | null;
  }> = {};

  const accountEmails = accounts.filter((a) => a.email).map((a) => a.email!);
  if (accountEmails.length > 0) {
    try {
      const warmupData = await getWarmupAnalytics(apiKey, accountEmails);
      if (warmupData.aggregate_data) {
        for (const [email, data] of Object.entries(warmupData.aggregate_data)) {
          warmup[email] = {
            sent: data.sent ?? 0,
            received: data.received ?? 0,
            landed_inbox: data.landed_inbox ?? 0,
            landed_spam: data.landed_spam ?? 0,
            health_score: data.health_score ?? null,
            health_score_label: data.health_score_label ?? null,
          };
        }
      }
    } catch (e) {
      errors.warmup = e instanceof Error ? e.message : "Failed to fetch warmup analytics";
    }
  }

  // --- Lead supply ---
  let totalLeads = 0;
  let totalContacted = 0;
  for (const ca of campaignAnalytics) {
    totalLeads += ca.leads_count ?? 0;
    totalContacted += ca.contacted_count ?? 0;
  }
  const uncontactedLeads = Math.max(0, totalLeads - totalContacted);

  return NextResponse.json({
    dailyTrends: dailyTrends.map((d) => ({
      date: d.date ?? null,
      sent: d.sent ?? 0,
      bounced: d.bounced ?? 0,
      replies: d.unique_replies ?? d.replies ?? 0,
      opportunities: d.unique_opportunities ?? d.opportunities ?? 0,
    })),
    stepStats: stepStats.map((s) => ({
      step: s.step ?? null,
      variant: s.variant ?? null,
      sent: s.sent ?? 0,
      replies: s.unique_replies ?? s.replies ?? 0,
      repliesAutomatic: s.unique_replies_automatic ?? s.replies_automatic ?? 0,
      replyRate: (s.sent ?? 0) > 0
        ? (((s.unique_replies ?? s.replies ?? 0) - (s.unique_replies_automatic ?? s.replies_automatic ?? 0)) / (s.sent ?? 1)) * 100
        : 0,
    })),
    accountDaily: accountDaily.map((a) => ({
      date: a.date ?? null,
      emailAccount: a.email_account ?? null,
      sent: a.sent ?? 0,
      bounced: a.bounced ?? 0,
      replies: a.unique_replies ?? a.replies ?? 0,
    })),
    warmup,
    leadSupply: {
      totalLeads,
      totalContacted,
      uncontactedLeads,
      daysLeftAt50PerDay: Math.ceil(uncontactedLeads / 50),
    },
    errors: Object.keys(errors).length > 0 ? errors : undefined,
    fetchedAt: new Date().toISOString(),
  });
}
