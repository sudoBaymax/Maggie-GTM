import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/command-center/analyze
 * Accepts raw command-center data and streams Claude's analysis back.
 * Streaming keeps the connection alive so Netlify doesn't kill it for inactivity.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = await req.json();

    const claudeConnector = await prisma.connector.findUnique({
      where: { connectorType: "claude" },
    });
    const claudeKey = claudeConnector?.apiKey || process.env.ANTHROPIC_API_KEY;

    if (!claudeKey) {
      return NextResponse.json({
        analysis: null,
        analysisError: "Connect Claude API in Connectors to get AI analysis",
      });
    }

    const prompt = buildAnalysisPrompt(data);

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": claudeKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 4096,
        stream: true,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(55000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return NextResponse.json({
        analysis: null,
        analysisError: `Claude API: ${res.status} ${body.slice(0, 200)}`,
      });
    }

    // Pipe Claude's SSE stream directly to the client
    return new Response(res.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis failed";
    return NextResponse.json({ analysis: null, analysisError: message });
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
