import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runSync } from "@/lib/sync/runner";

/**
 * GET /api/command-center
 * Pulls live data from Instantly + HubSpot via the sync runner,
 * then optionally runs it through Claude for analysis.
 */
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get Claude API key
    const claudeConnector = await prisma.connector.findUnique({
      where: { connectorType: "claude" },
    });
    const claudeKey = claudeConnector?.apiKey || process.env.ANTHROPIC_API_KEY;

    // Fetch live data using the typed sync runner (not raw fetch)
    const [instantlyResult, hubspotResult] = await Promise.allSettled([
      runSync("instantly"),
      runSync("hubspot"),
    ]);

    const data: Record<string, unknown> = { fetchedAt: new Date().toISOString() };
    const errors: string[] = [];

    if (instantlyResult.status === "fulfilled" && instantlyResult.value.success) {
      data.instantly = instantlyResult.value.data;
    } else {
      const msg = instantlyResult.status === "fulfilled"
        ? instantlyResult.value.error
        : instantlyResult.reason?.message;
      if (msg) errors.push(`Instantly: ${msg}`);
    }

    if (hubspotResult.status === "fulfilled" && hubspotResult.value.success) {
      data.hubspot = hubspotResult.value.data;
    } else {
      const msg = hubspotResult.status === "fulfilled"
        ? hubspotResult.value.error
        : hubspotResult.reason?.message;
      if (msg) errors.push(`HubSpot: ${msg}`);
    }

    if (errors.length > 0) data.errors = errors;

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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Command center failed" },
      { status: 500 }
    );
  }
}

function buildAnalysisPrompt(data: Record<string, unknown>): string {
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  });

  return `You are the GTM analyst for Magni (magnihq.com, YC W27). Magni optimizes AI inference — custom engines that make models run faster/cheaper on the same GPUs.

Today is ${today}.

Here is live data from our outreach tools. Analyze it and give me a command-center briefing.

## Instantly (cold email)
${data.instantly ? JSON.stringify(data.instantly, null, 2) : "Not connected"}

## HubSpot (CRM)
${data.hubspot ? JSON.stringify(data.hubspot, null, 2) : "Not connected"}

## Errors
${data.errors ? JSON.stringify(data.errors) : "None"}

---

Give me this exact structure. Use real numbers from the data above. Never make up numbers.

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
Numbered list of 5-7 specific actions, ordered by impact

### TODAY'S TOP 3
The three most important things to do today, in priority order. Be specific.

If any data is missing or a provider isn't connected, say what's missing and what it blocks.`;
}
