import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import {
  listCampaigns,
  getCampaignAnalytics,
  listAccounts,
} from "@/lib/connectors/instantly/client";
import {
  listAllDeals,
  listDealPipelines,
  batchGetDealMeetingAssociations,
  getMeetingsByIds,
  HubSpotAuthError,
  HubSpotApiError,
} from "@/lib/connectors/hubspot/client";
import type { Campaign, CampaignAnalytics, Account } from "@/lib/connectors/instantly/types";

/**
 * GET /api/home — aggregated summary for the Home page.
 *
 * Returns data from three sources (Instantly, HubSpot, LinkedIn DB).
 * Partial failures are tolerated: if one source fails, the others still return.
 *
 * Response shape:
 * {
 *   email: { campaigns, totals, accounts, errors } | null,
 *   crm: { stageCounts, totalDeals, pipelineValue, meetingsThisWeek } | null,
 *   linkedin: { connectsSent, connectsAccepted, replies, meetingsBooked, ... } | null,
 *   errors: { email?, crm?, linkedin? },
 *   fetchedAt: string,
 * }
 */
export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  const topErrors: Record<string, string> = {};

  // Run all three data sources in parallel
  const [emailResult, crmResult, linkedinResult] = await Promise.allSettled([
    fetchEmailData(),
    fetchCrmData(),
    fetchLinkedInData(),
  ]);

  let email = null;
  if (emailResult.status === "fulfilled") {
    if (emailResult.value.error) {
      topErrors.email = emailResult.value.error;
    } else {
      email = emailResult.value.data;
    }
  } else {
    topErrors.email = emailResult.reason?.message ?? "Failed to fetch email data";
  }

  let crm = null;
  if (crmResult.status === "fulfilled") {
    if (crmResult.value.error) {
      topErrors.crm = crmResult.value.error;
    } else {
      crm = crmResult.value.data;
    }
  } else {
    topErrors.crm = crmResult.reason?.message ?? "Failed to fetch CRM data";
  }

  let linkedin = null;
  if (linkedinResult.status === "fulfilled") {
    if (linkedinResult.value.error) {
      topErrors.linkedin = linkedinResult.value.error;
    } else {
      linkedin = linkedinResult.value.data;
    }
  } else {
    topErrors.linkedin = linkedinResult.reason?.message ?? "Failed to fetch LinkedIn data";
  }

  return NextResponse.json({
    email,
    crm,
    linkedin,
    errors: Object.keys(topErrors).length > 0 ? topErrors : undefined,
    fetchedAt: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Email (Instantly)
// ---------------------------------------------------------------------------

async function fetchEmailData(): Promise<{
  data: {
    campaigns: Array<{
      id: string;
      name: string;
      isWarmup: boolean;
      sent: number;
      contacted: number;
      bounced: number;
      replies: number;
      opportunities: number;
    }>;
    totals: {
      sent: number;
      contacted: number;
      bounced: number;
      bounceRate: number;
      replies: number;
      replyRate: number;
      positiveReplies: number;
      positiveReplyRate: number;
      inboxCount: number;
      inboxesHealthy: number;
    };
    errors?: Record<string, string>;
  } | null;
  error: string | null;
}> {
  const connector = await prisma.connector.findUnique({
    where: { connectorType: "instantly" },
  });

  if (!connector || connector.status !== "CONNECTED") {
    return { data: null, error: "Instantly is not connected" };
  }

  if (!connector.apiKey || connector.apiKey === DECRYPTION_FAILED) {
    return { data: null, error: "Instantly API key could not be decrypted" };
  }

  const apiKey = connector.apiKey;
  const errors: Record<string, string> = {};

  const [campaignsResult, analyticsResult, accountsResult] =
    await Promise.allSettled([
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

  // Build analytics map
  const analyticsById = new Map(
    allAnalytics.filter((a) => a.campaign_id).map((a) => [a.campaign_id, a]),
  );

  // Count inboxes
  const inboxEmails = new Set<string>();
  if (accounts.length > 0) {
    for (const a of accounts) {
      if (a.email) inboxEmails.add(a.email);
    }
  } else {
    for (const c of allCampaigns) {
      if (c.email_list) {
        for (const email of c.email_list) inboxEmails.add(email);
      }
    }
  }

  // Build campaigns list (all, flagged as warmup)
  const campaigns = allCampaigns
    .filter((c) => c.id)
    .map((c) => {
      const stats = analyticsById.get(c.id!);
      const isWarmup = typeof c.name === "string" && c.name.startsWith("Warmup");
      return {
        id: c.id!,
        name: c.name ?? "Untitled",
        isWarmup,
        sent: stats?.emails_sent_count ?? 0,
        contacted: stats?.contacted_count ?? 0,
        bounced: stats?.bounced_count ?? 0,
        replies: Math.max(
          0,
          (stats?.reply_count_unique ?? 0) - (stats?.reply_count_automatic_unique ?? 0),
        ),
        opportunities: stats?.total_opportunities ?? 0,
      };
    });

  // All-time totals (across all campaigns — frontend filters client-side)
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

  const realReplies = Math.max(0, totalReplies - totalAutoReplies);

  const totals = {
    sent: totalSent,
    contacted: totalContacted,
    bounced: totalBounced,
    bounceRate: totalContacted > 0 ? (totalBounced / totalContacted) * 100 : 0,
    replies: realReplies,
    replyRate: totalContacted > 0 ? (realReplies / totalContacted) * 100 : 0,
    positiveReplies: totalOpportunities,
    positiveReplyRate:
      totalContacted > 0 ? (totalOpportunities / totalContacted) * 100 : 0,
    inboxCount: inboxEmails.size,
    // Instantly account status: 1=active
    inboxesHealthy: accounts.filter((a) => a.status === 1).length,
  };

  return {
    data: {
      campaigns,
      totals,
      errors: Object.keys(errors).length > 0 ? errors : undefined,
    },
    error: null,
  };
}

// ---------------------------------------------------------------------------
// CRM (HubSpot)
// ---------------------------------------------------------------------------

async function fetchCrmData(): Promise<{
  data: {
    stageCounts: Array<{ label: string; count: number }>;
    totalDeals: number;
    pipelineValue: number;
    meetingsThisWeek: number;
  } | null;
  error: string | null;
}> {
  const connector = await prisma.connector.findUnique({
    where: { connectorType: "hubspot" },
  });

  if (!connector || connector.status !== "CONNECTED") {
    return { data: null, error: "HubSpot is not connected" };
  }

  if (!connector.apiKey || connector.apiKey === DECRYPTION_FAILED) {
    return { data: null, error: "HubSpot API key could not be decrypted" };
  }

  const token = connector.apiKey;

  try {
    const [deals, pipelines] = await Promise.all([
      listAllDeals(token),
      listDealPipelines(token),
    ]);

    // Build stage lookup
    const stageMap = new Map<string, { label: string; displayOrder: number }>();
    for (const pipeline of pipelines) {
      for (const stage of pipeline.stages) {
        stageMap.set(stage.id, { label: stage.label, displayOrder: stage.displayOrder });
      }
    }

    // Count deals per stage + sum pipeline value
    const stageCountMap = new Map<string, { label: string; count: number; order: number }>();
    let pipelineValue = 0;

    for (const deal of deals) {
      const stageId = deal.properties.dealstage;
      if (!stageId) continue;

      const stageInfo = stageMap.get(stageId);
      const label = stageInfo?.label ?? stageId;
      const order = stageInfo?.displayOrder ?? 999;

      const existing = stageCountMap.get(stageId);
      if (existing) {
        existing.count++;
      } else {
        stageCountMap.set(stageId, { label, count: 1, order });
      }

      const amount = parseFloat(deal.properties.amount ?? "0");
      if (!isNaN(amount)) pipelineValue += amount;
    }

    const stageCounts = [...stageCountMap.values()]
      .sort((a, b) => a.order - b.order)
      .map(({ label, count }) => ({ label, count }));

    // Count meetings this week: deals with associated meetings starting this week
    let meetingsThisWeek = 0;
    try {
      const dealIds = deals.map((d) => d.id);
      if (dealIds.length > 0) {
        const dealMeetingMap = await batchGetDealMeetingAssociations(token, dealIds);
        const allMeetingIds: string[] = [];
        for (const meetingIds of dealMeetingMap.values()) {
          allMeetingIds.push(...meetingIds);
        }

        if (allMeetingIds.length > 0) {
          const meetingsMap = await getMeetingsByIds(token, allMeetingIds);

          const now = new Date();
          // Week boundaries: Monday 00:00 UTC to Sunday 23:59 UTC
          const dayOfWeek = now.getUTCDay();
          const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
          const weekStart = new Date(now);
          weekStart.setUTCDate(now.getUTCDate() - diffToMonday);
          weekStart.setUTCHours(0, 0, 0, 0);
          const weekEnd = new Date(weekStart);
          weekEnd.setUTCDate(weekStart.getUTCDate() + 7);

          const countedMeetings = new Set<string>();
          for (const [meetingId, meeting] of meetingsMap) {
            if (!meeting.startTime || countedMeetings.has(meetingId)) continue;
            const start = new Date(meeting.startTime);
            if (!isNaN(start.getTime()) && start >= weekStart && start < weekEnd) {
              countedMeetings.add(meetingId);
              meetingsThisWeek++;
            }
          }
        }
      }
    } catch {
      // Meetings count is best-effort; don't fail the whole CRM section
    }

    return {
      data: {
        stageCounts,
        totalDeals: deals.length,
        pipelineValue,
        meetingsThisWeek,
      },
      error: null,
    };
  } catch (err) {
    if (err instanceof HubSpotAuthError) {
      return { data: null, error: "HubSpot token expired or invalid" };
    }
    if (err instanceof HubSpotApiError) {
      return { data: null, error: `HubSpot API error: ${err.message}` };
    }
    return { data: null, error: "Failed to fetch CRM data" };
  }
}

// ---------------------------------------------------------------------------
// LinkedIn (DB)
// ---------------------------------------------------------------------------

async function fetchLinkedInData(): Promise<{
  data: {
    connectsSent: number;
    connectsAccepted: number;
    messagesSent: number;
    replies: number;
    positiveReplies: number;
    meetingsBooked: number;
    acceptanceRate: number;
    replyRate: number;
  } | null;
  error: string | null;
}> {
  try {
    // Last 7 days of LinkedIn data
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
    sevenDaysAgo.setUTCHours(0, 0, 0, 0);

    const rows = await prisma.linkedInWeeklyRow.findMany({
      where: { date: { gte: sevenDaysAgo } },
    });

    if (rows.length === 0) {
      return {
        data: {
          connectsSent: 0,
          connectsAccepted: 0,
          messagesSent: 0,
          replies: 0,
          positiveReplies: 0,
          meetingsBooked: 0,
          acceptanceRate: 0,
          replyRate: 0,
        },
        error: null,
      };
    }

    let connectsSent = 0;
    let connectsAccepted = 0;
    let messagesSent = 0;
    let replies = 0;
    let positiveReplies = 0;
    let meetingsBooked = 0;

    for (const row of rows) {
      connectsSent += row.connectsSent;
      connectsAccepted += row.connectsAccepted;
      messagesSent += row.messagesSent;
      replies += row.replies;
      positiveReplies += row.positiveReplies;
      meetingsBooked += row.meetingsBooked;
    }

    return {
      data: {
        connectsSent,
        connectsAccepted,
        messagesSent,
        replies,
        positiveReplies,
        meetingsBooked,
        acceptanceRate: connectsSent > 0 ? (connectsAccepted / connectsSent) * 100 : 0,
        replyRate: messagesSent > 0 ? (replies / messagesSent) * 100 : 0,
      },
      error: null,
    };
  } catch {
    return { data: null, error: "Failed to query LinkedIn data" };
  }
}
