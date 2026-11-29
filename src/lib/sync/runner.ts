import { prisma } from "@/lib/prisma";
import * as instantly from "@/lib/connectors/instantly/client";
import * as hubspot from "@/lib/connectors/hubspot/client";

export interface SyncResult {
  provider: string;
  success: boolean;
  error?: string;
  data?: Record<string, unknown>;
  fetchedAt: string;
  durationMs: number;
}

export async function runSync(provider: "instantly" | "hubspot"): Promise<SyncResult> {
  const start = Date.now();
  const fetchedAt = new Date().toISOString();

  const connector = await prisma.connector.findUnique({
    where: { connectorType: provider },
  });

  if (!connector || connector.status !== "CONNECTED" || !connector.apiKey) {
    return {
      provider,
      success: false,
      error: `${provider} is not connected. Go to Connectors to set it up.`,
      fetchedAt,
      durationMs: Date.now() - start,
    };
  }

  try {
    if (provider === "instantly") {
      const data = await fetchInstantly(connector.apiKey);
      return { provider, success: true, data, fetchedAt, durationMs: Date.now() - start };
    } else {
      const data = await fetchHubSpot(connector.apiKey);
      return { provider, success: true, data, fetchedAt, durationMs: Date.now() - start };
    }
  } catch (err) {
    return {
      provider,
      success: false,
      error: err instanceof Error ? err.message : "Unknown error",
      fetchedAt,
      durationMs: Date.now() - start,
    };
  }
}

async function fetchInstantly(apiKey: string): Promise<Record<string, unknown>> {
  const [campaigns, analytics, accounts, replies] = await Promise.allSettled([
    instantly.listCampaigns(apiKey),
    instantly.getCampaignAnalytics(apiKey),
    instantly.listAccounts(apiKey),
    instantly.listEmails(apiKey, { limit: 50, ue_type: 2 }),
  ]);

  // Merge analytics into campaigns
  const campaignList = campaigns.status === "fulfilled" ? campaigns.value : [];
  const analyticsList = analytics.status === "fulfilled" ? analytics.value : [];

  const statsById = new Map(analyticsList.map(a => [a.campaign_id, a]));
  const mergedCampaigns = campaignList.map(c => {
    const stats = statsById.get(c.id);
    if (!stats) return { ...c, _hasAnalytics: false };
    const replyUnique = stats.reply_count_unique ?? 0;
    const replyAuto = stats.reply_count_automatic_unique ?? 0;
    const contacted = stats.contacted_count ?? 0;
    const replied = replyUnique - replyAuto;
    const bounced = stats.bounced_count ?? 0;
    return {
      ...c,
      _hasAnalytics: true,
      emails_sent: stats.emails_sent_count ?? null,
      contacted: stats.contacted_count ?? null,
      opened: stats.open_count_unique ?? null,
      replied: replied >= 0 ? replied : null,
      bounced: stats.bounced_count ?? null,
      unsubscribed: stats.unsubscribed_count ?? null,
      opportunities: stats.total_opportunities ?? null,
      reply_rate: contacted > 0 && replied >= 0
        ? ((replied / contacted) * 100).toFixed(1) + "%"
        : null,
      bounce_rate: contacted > 0 && bounced >= 0
        ? ((bounced / contacted) * 100).toFixed(1) + "%"
        : null,
    };
  });

  return {
    campaigns: mergedCampaigns,
    analyticsMatched: analyticsList.length,
    accounts: accounts.status === "fulfilled" ? accounts.value : null,
    accountsError: accounts.status === "rejected" ? accounts.reason?.message : null,
    replies: replies.status === "fulfilled" ? replies.value : null,
    repliesError: replies.status === "rejected" ? replies.reason?.message : null,
    campaignsError: campaigns.status === "rejected" ? campaigns.reason?.message : null,
    analyticsError: analytics.status === "rejected" ? analytics.reason?.message : null,
  };
}

async function fetchHubSpot(token: string): Promise<Record<string, unknown>> {
  const [contacts, deals, companies, contactCount] = await Promise.allSettled([
    hubspot.listContacts(token),
    hubspot.listDeals(token),
    hubspot.listCompanies(token),
    hubspot.getContactCount(token),
  ]);

  return {
    contacts: contacts.status === "fulfilled" ? contacts.value : null,
    contactsError: contacts.status === "rejected" ? contacts.reason?.message : null,
    deals: deals.status === "fulfilled" ? deals.value : null,
    dealsError: deals.status === "rejected" ? deals.reason?.message : null,
    companies: companies.status === "fulfilled" ? companies.value : null,
    companiesError: companies.status === "rejected" ? companies.reason?.message : null,
    contactCount: contactCount.status === "fulfilled" ? contactCount.value : null,
    contactCountError: contactCount.status === "rejected" ? contactCount.reason?.message : null,
  };
}
