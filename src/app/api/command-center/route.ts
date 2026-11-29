import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/command-center
 * Pulls live data from Instantly + HubSpot, runs it through Claude
 * for analysis, strengths/weaknesses, and a daily/weekly action plan.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Get connector credentials
  const [instantly, hubspot] = await Promise.all([
    prisma.connector.findUnique({ where: { connectorType: "instantly" } }),
    prisma.connector.findUnique({ where: { connectorType: "hubspot" } }),
  ]);

  const claudeConnector = await prisma.connector.findUnique({
    where: { connectorType: "claude" },
  });
  const claudeKey = claudeConnector?.apiKey || process.env.ANTHROPIC_API_KEY;

  // Fetch live data from both providers in parallel
  const data: Record<string, unknown> = { fetchedAt: new Date().toISOString() };
  const errors: string[] = [];

  if (instantly?.apiKey && instantly.status === "CONNECTED") {
    try {
      const headers = { Authorization: `Bearer ${instantly.apiKey}` };
      const timeout = 10000;

      const [campaigns, analytics, accounts, replies] = await Promise.allSettled([
        fetch("https://api.instantly.ai/api/v2/campaigns?limit=100", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
        fetch("https://api.instantly.ai/api/v2/campaigns/analytics", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
        fetch("https://api.instantly.ai/api/v2/accounts?limit=100", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
        fetch("https://api.instantly.ai/api/v2/emails?limit=50&ue_type=2", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
      ]);

      data.instantly = {
        campaigns: campaigns.status === "fulfilled" ? campaigns.value : null,
        analytics: analytics.status === "fulfilled" ? analytics.value : null,
        accounts: accounts.status === "fulfilled" ? accounts.value : null,
        recentReplies: replies.status === "fulfilled" ? replies.value : null,
      };
    } catch (err) {
      errors.push(`Instantly: ${err instanceof Error ? err.message : "failed"}`);
    }
  } else {
    errors.push("Instantly not connected");
  }

  if (hubspot?.apiKey && hubspot.status === "CONNECTED") {
    try {
      const headers = { Authorization: `Bearer ${hubspot.apiKey}` };
      const timeout = 10000;

      const [contacts, deals, companies] = await Promise.allSettled([
        fetch("https://api.hubapi.com/crm/v3/objects/contacts?limit=100&properties=email,firstname,lastname,company,lifecyclestage,hs_lead_status,createdate,lastmodifieddate", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
        fetch("https://api.hubapi.com/crm/v3/objects/deals?limit=100&properties=dealname,dealstage,amount,pipeline,closedate,createdate", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
        fetch("https://api.hubapi.com/crm/v3/objects/companies?limit=50&properties=name,domain,industry,numberofemployees", { headers, signal: AbortSignal.timeout(timeout) }).then(r => r.json()),
      ]);

      data.hubspot = {
        contacts: contacts.status === "fulfilled" ? contacts.value : null,
        deals: deals.status === "fulfilled" ? deals.value : null,
        companies: companies.status === "fulfilled" ? companies.value : null,
      };
    } catch (err) {
      errors.push(`HubSpot: ${err instanceof Error ? err.message : "failed"}`);
    }
  } else {
    errors.push("HubSpot not connected");
  }

  if (errors.length > 0) {
    data.errors = errors;
  }

  // If no Claude key, return raw data without analysis
  if (!claudeKey) {
    return NextResponse.json({
      ...data,
      analysis: null,
      analysisError: "Connect Claude API in Connectors to get AI analysis",
    });
  }

  // Build the prompt with real data
  const prompt = buildAnalysisPrompt(data);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": claudeKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 4096,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return NextResponse.json({
        ...data,
        analysis: null,
        analysisError: `Claude API: ${res.status} ${body.slice(0, 200)}`,
      });
    }

    const result = await res.json();
    const analysisText = result.content?.[0]?.text || "";

    return NextResponse.json({ ...data, analysis: analysisText });
  } catch (err) {
    return NextResponse.json({
      ...data,
      analysis: null,
      analysisError: `Claude API: ${err instanceof Error ? err.message : "timeout"}`,
    });
  }
}

function buildAnalysisPrompt(data: Record<string, unknown>): string {
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const instantly = data.instantly as Record<string, unknown> | undefined;
  const hubspot = data.hubspot as Record<string, unknown> | undefined;

  return `You are the GTM analyst for Magni (magnihq.com, YC W27). Magni optimizes AI inference — custom engines that make models run faster/cheaper on the same GPUs.

Today is ${today}.

Here is live data from our outreach tools. Analyze it and give me a command-center briefing.

## Instantly (cold email)
${instantly ? JSON.stringify(instantly, null, 2) : "Not connected"}

## HubSpot (CRM)
${hubspot ? JSON.stringify(hubspot, null, 2) : "Not connected"}

## Errors
${data.errors ? JSON.stringify(data.errors) : "None"}

---

Give me this exact structure in your response. Use real numbers from the data above. Never make up numbers.

### TODAY'S SNAPSHOT
- Emails sent (total across all campaigns)
- Reply rate (unique replies minus auto-replies, divided by contacted)
- Bounce rate (bounced / contacted) — flag if above 3%
- Active sending accounts and their warmup status
- HubSpot contacts count, deals count, pipeline value

### DOMAIN & INBOX HEALTH
- Which sending accounts have issues (paused, high bounce, warmup problems)
- Which campaigns have bounce rate > 3% (risk to domain reputation)
- Any accounts that should be paused or removed

### STRENGTHS
- What's working: best-performing campaigns by reply rate, best subject lines (if visible), best-performing sending accounts

### WEAKNESSES
- What's broken or underperforming: low reply rates, high bounces, stale deals, missing data
- Leads that replied but have no deal in HubSpot (missed follow-up)

### THIS WEEK'S PLAN (7 days)
Numbered list of 5-7 specific actions, ordered by impact:
- Each action should be concrete and doable this week
- Include which tool to do it in (Instantly, HubSpot, Maggie)
- Estimate effort (5 min, 30 min, 2 hours)

### TODAY'S TOP 3
The three most important things to do today, in priority order. Be specific.

If any data is missing or a provider isn't connected, say what's missing and what it blocks.`;
}
