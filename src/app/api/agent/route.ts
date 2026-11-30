import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runSync } from "@/lib/sync/runner";

/**
 * POST /api/agent — Claude agent that can see and act on Maggie data.
 * Accepts a message, optionally fetches live data, sends to Claude with
 * system context about the GTM setup, returns the response.
 */
export async function POST(request: NextRequest) {
  try {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { message, includeData } = await request.json();
  if (!message || typeof message !== "string") {
    return NextResponse.json({ error: "message is required" }, { status: 400 });
  }

  // Get Claude API key
  const claudeConnector = await prisma.connector.findUnique({
    where: { connectorType: "claude" },
  });
  const claudeKey = claudeConnector?.apiKey || process.env.ANTHROPIC_API_KEY;
  if (!claudeKey) {
    return NextResponse.json(
      { error: "Connect Claude API in Connectors first" },
      { status: 400 }
    );
  }

  // Optionally fetch live data to include in context
  let dataContext = "";
  if (includeData !== false) {
    const [instantly, hubspot] = await Promise.allSettled([
      runSync("instantly"),
      runSync("hubspot"),
    ]);

    if (instantly.status === "fulfilled" && instantly.value.success) {
      dataContext += "\n## Live Instantly Data\n" + JSON.stringify(instantly.value.data, null, 2);
    }
    if (hubspot.status === "fulfilled" && hubspot.value.success) {
      dataContext += "\n## Live HubSpot Data\n" + JSON.stringify(hubspot.value.data, null, 2);
    }
  }

  // Get lead and campaign counts from Maggie's database
  const [leadCount, campaignCount, emailCount] = await Promise.all([
    prisma.lead.count(),
    prisma.campaign.count(),
    prisma.campaignEmail.count({ where: { status: { not: "DRAFT" } } }),
  ]);

  const systemPrompt = `You are Maggie, the AI GTM assistant for Magni (magnihq.com, YC W27). Magni optimizes AI inference — custom engines that make models run faster and cheaper on the same GPUs.

You help Joseph (founding GTM) run outbound sales: cold email via Instantly, LinkedIn outreach, cold calling, and CRM management in HubSpot.

Your capabilities:
- You can see live data from Instantly (campaigns, analytics, sending accounts, replies) and HubSpot (contacts, deals, companies)
- You know the current state of Maggie's database: ${leadCount} leads, ${campaignCount} campaigns, ${emailCount} emails sent
- You can analyze campaign performance, identify what's working, and suggest improvements
- You can help write email copy, suggest targeting changes, and plan outreach sequences
- You can check deliverability health (bounce rates, spam rates) and suggest fixes

Your personality:
- Direct and action-oriented. Lead with what to do, not theory.
- Use real numbers from the data. Never make up stats.
- When you don't have data, say so and say what data would answer the question.
- Think like a sales ops person who's done this before.

Current GTM setup:
- 4-step email sequence: days 1, 2, 4, 6
- Target: 50 new prospects per day
- 15 sending inboxes (10 Magni, 5 cosmicnimble)
- Warmup campaigns running, main campaign paused until deliverability improves
- Goal: 30 meetings in December, 100 in January
${dataContext}`;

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
        system: systemPrompt,
        messages: [{ role: "user", content: message }],
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `Claude API: ${res.status} ${body.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const result = await res.json();
    const reply = result.content?.[0]?.text || "";

    return NextResponse.json({ reply });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent failed" },
      { status: 500 }
    );
  }
  } catch (outerErr) {
    return NextResponse.json(
      { error: outerErr instanceof Error ? outerErr.message : "Server error" },
      { status: 500 }
    );
  }
}
