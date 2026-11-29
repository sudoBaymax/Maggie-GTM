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

  const [campaignsRes, accountsRes, emailsRes] = await Promise.allSettled([
    fetch("https://api.instantly.ai/api/v2/campaigns?limit=50", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
    fetch("https://api.instantly.ai/api/v2/accounts?limit=50", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
    fetch("https://api.instantly.ai/api/v2/emails?limit=50", {
      headers,
      signal: AbortSignal.timeout(timeout),
    }),
  ]);

  return {
    provider: "instantly",
    campaigns: await extractResult(campaignsRes, "campaigns"),
    accounts: await extractResult(accountsRes, "accounts"),
    emails: await extractResult(emailsRes, "emails"),
  };
}

// --- HubSpot ---

async function fetchHubSpotData(
  accessToken: string,
  refreshToken: string | null,
  config: Record<string, unknown> | null,
  connectorType: string
) {
  let token = accessToken;

  // Check if token needs refresh
  const expiresAt = config?.expiresAt as string | undefined;
  if (expiresAt && new Date(expiresAt) < new Date()) {
    if (!refreshToken) {
      return {
        provider: "hubspot",
        error: "HubSpot token expired and no refresh token available. Reconnect in Connectors.",
      };
    }
    try {
      token = await refreshHubSpotToken(refreshToken, connectorType);
    } catch (err) {
      return {
        provider: "hubspot",
        error: `Token refresh failed: ${err instanceof Error ? err.message : "unknown"}`,
      };
    }
  }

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

  return {
    provider: "hubspot",
    contacts: await extractResult(contactsRes, "contacts"),
    deals: await extractResult(dealsRes, "deals"),
  };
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
