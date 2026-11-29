import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/data?provider=instantly|hubspot
 * Live read-only fetch from the provider API using stored credentials.
 * Returns the data or the exact error the provider returned.
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const provider = request.nextUrl.searchParams.get("provider");
  if (!provider || !["instantly", "hubspot"].includes(provider)) {
    return NextResponse.json(
      { error: "provider must be 'instantly' or 'hubspot'" },
      { status: 400 }
    );
  }

  const connector = await prisma.connector.findUnique({
    where: { connectorType: provider },
  });

  if (!connector || connector.status !== "CONNECTED" || !connector.apiKey) {
    return NextResponse.json(
      { error: `${provider} is not connected. Go to Connectors to set it up.` },
      { status: 400 }
    );
  }

  const apiKey = connector.apiKey;

  try {
    if (provider === "instantly") {
      return NextResponse.json(await fetchInstantlyData(apiKey));
    } else {
      const config = connector.config as Record<string, unknown> | null;
      const oauthToken = connector.oauthToken;
      return NextResponse.json(
        await fetchHubSpotData(apiKey, oauthToken, config, connector.connectorType)
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

// --- Instantly ---

async function fetchInstantlyData(apiKey: string) {
  const headers = { Authorization: `Bearer ${apiKey}` };
  const timeout = 10000;

  const [campaignsRes, analyticsRes, accountsRes, repliesRes] = await Promise.allSettled([
    fetch("https://api.instantly.ai/api/v2/campaigns?limit=50", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
    // Campaign analytics: sent, opened, replied, bounced per campaign
    fetch("https://api.instantly.ai/api/v2/campaigns/analytics", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
    fetch("https://api.instantly.ai/api/v2/accounts?limit=50", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
    // ue_type=2 = received emails (replies only)
    // From api_v2.json: "ue_type": {"enum":[1,2,3,4], "x-enumDescriptions":{"1":"Sent from campaign","2":"Received","3":"Sent","4":"Scheduled"}}
    fetch("https://api.instantly.ai/api/v2/emails?limit=50&ue_type=2", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
  ]);

  // Merge campaign list with analytics
  const campaigns = await extractResult(campaignsRes, "campaigns");
  const analytics = await extractResult(analyticsRes, "analytics");

  // Analytics metadata for the raw toggle
  let analyticsSample: string[] = [];
  let analyticsCount = 0;
  let matchedCount = 0;

  if (campaigns.data && analytics.data) {
    const campaignItems = extractItems(campaigns.data);
    const analyticsItems = extractItems(analytics.data);
    analyticsCount = analyticsItems.length;

    // Capture the real field names from the first analytics item
    if (analyticsItems.length > 0) {
      analyticsSample = Object.keys(analyticsItems[0]);
    }

    const statsById = new Map<string, Record<string, unknown>>();
    for (const a of analyticsItems) {
      const id = String(a.campaign_id || a.id || "");
      if (id) statsById.set(id, a);
    }
    for (const c of campaignItems) {
      const id = String(c.id || "");
      const stats = statsById.get(id);
      if (stats) {
        matchedCount++;
        // Real Instantly analytics fields (GET /api/v2/campaigns/analytics):
        // campaign_id, campaign_status, leads_count, contacted_count,
        // emails_sent_count, open_count_unique, reply_count_unique,
        // reply_count_automatic_unique, bounced_count, unsubscribed_count,
        // total_opportunities, completed_count
        c.sent = stats.emails_sent_count ?? null;
        c.contacted = stats.contacted_count ?? null;
        c.opened = stats.open_count_unique ?? null;
        c.bounced = stats.bounced_count ?? null;
        c.unsubscribed = stats.unsubscribed_count ?? null;
        c.opportunities = stats.total_opportunities ?? null;
        c.leads = stats.leads_count ?? null;
        c.campaign_status_code = stats.campaign_status ?? null;

        // reply = unique replies minus automatic replies
        const replyUnique = stats.reply_count_unique != null ? Number(stats.reply_count_unique) : null;
        const replyAuto = stats.reply_count_automatic_unique != null ? Number(stats.reply_count_automatic_unique) : 0;
        c.replied = replyUnique != null ? replyUnique - replyAuto : null;

        // Reply rate based on contacted (not sent), excluding auto-replies
        const contacted = c.contacted != null ? Number(c.contacted) : null;
        const replied = c.replied != null ? Number(c.replied) : null;
        c.reply_rate =
          contacted != null && replied != null && contacted > 0
            ? ((replied / contacted) * 100).toFixed(1) + "%"
            : "—";

        // Bounce rate
        const bounced = c.bounced != null ? Number(c.bounced) : null;
        c.bounce_rate =
          contacted != null && bounced != null && contacted > 0
            ? ((bounced / contacted) * 100).toFixed(1) + "%"
            : "—";
      }
    }
    campaigns.data = campaignItems;
  }

  // Include first raw analytics item so the UI can show real field names
  const analyticsItems = analytics.data ? extractItems(analytics.data) : [];
  const rawAnalyticsSample = analyticsItems.length > 0 ? analyticsItems[0] : null;

  return {
    provider: "instantly",
    campaigns,
    analyticsMeta: {
      error: analytics.error || null,
      sampleKeys: analyticsSample,
      analyticsCount,
      matchedCount,
      rawSample: rawAnalyticsSample,
    },
    accounts: await extractResult(accountsRes, "accounts"),
    replies: await extractResult(repliesRes, "replies"),
  };
}

function extractItems(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (Array.isArray(d.items)) return d.items;
    if (Array.isArray(d.data)) return d.data;
    if (Array.isArray(d.results)) return d.results;
  }
  return [];
}

// --- HubSpot ---

async function fetchHubSpotData(
  accessToken: string,
  refreshToken: string | null,
  config: Record<string, unknown> | null,
  connectorType: string
) {
  const result = await fetchHubSpotWithToken(accessToken);

  // If we got a 401, try to refresh and retry once
  if (result.is401) {
    if (!refreshToken) {
      return {
        provider: "hubspot",
        error: "HubSpot token rejected (401). No refresh token — this is a private-app token. Reconnect in Connectors.",
      };
    }

    const clientId = process.env.HUBSPOT_CLIENT_ID;
    const clientSecret = process.env.HUBSPOT_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return {
        provider: "hubspot",
        error: "HubSpot token expired and HUBSPOT_CLIENT_ID/SECRET not configured for refresh. Use a private-app token instead.",
      };
    }

    try {
      const newToken = await refreshHubSpotToken(refreshToken, connectorType);
      const retried = await fetchHubSpotWithToken(newToken);
      return { provider: "hubspot", contacts: retried.contacts, deals: retried.deals };
    } catch (err) {
      return {
        provider: "hubspot",
        error: `Token refresh failed: ${err instanceof Error ? err.message : "unknown"}`,
      };
    }
  }

  return { provider: "hubspot", contacts: result.contacts, deals: result.deals };
}

async function fetchHubSpotWithToken(token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const timeout = 10000;

  const [contactsRes, dealsRes] = await Promise.allSettled([
    fetch(
      "https://api.hubapi.com/crm/v3/objects/contacts?limit=50&properties=email,firstname,lastname,company,phone,lifecyclestage,hs_lead_status",
      { headers, signal: AbortSignal.timeout(timeout) }
    ),
    fetch(
      "https://api.hubapi.com/crm/v3/objects/deals?limit=50&properties=dealname,dealstage,amount,pipeline,closedate",
      { headers, signal: AbortSignal.timeout(timeout) }
    ),
  ]);

  const contacts = await extractResult(contactsRes, "contacts");
  const deals = await extractResult(dealsRes, "deals");

  // Detect 401 on either call
  const is401 =
    (contactsRes.status === "fulfilled" && contactsRes.value.status === 401) ||
    (dealsRes.status === "fulfilled" && dealsRes.value.status === 401);

  return { contacts, deals, is401 };
}

async function refreshHubSpotToken(
  refreshToken: string,
  connectorType: string
): Promise<string> {
  const clientId = process.env.HUBSPOT_CLIENT_ID;
  const clientSecret = process.env.HUBSPOT_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("HUBSPOT_CLIENT_ID or HUBSPOT_CLIENT_SECRET not configured");
  }

  const res = await fetch("https://api.hubapi.com/oauth/v1/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HubSpot refresh returned ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = await res.json();

  // Update the stored token
  await prisma.connector.update({
    where: { connectorType },
    data: {
      apiKey: data.access_token,
      oauthToken: data.refresh_token || refreshToken,
      config: {
        expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
        tokenType: data.token_type,
      },
    },
  });

  return data.access_token;
}

// --- Helpers ---

async function extractResult(
  result: PromiseSettledResult<Response>,
  label: string
) {
  if (result.status === "rejected") {
    return { error: `Failed to fetch ${label}: ${result.reason?.message || "timeout"}` };
  }

  const res = result.value;
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let errorMsg = `${label}: ${res.status}`;
    try {
      const j = JSON.parse(body);
      if (j.message) errorMsg = `${label}: ${j.message}`;
      else if (j.error) errorMsg = `${label}: ${j.error}`;
    } catch {}
    return { error: errorMsg };
  }

  const data = await res.json();
  return { data };
}
