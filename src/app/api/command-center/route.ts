import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runSync } from "@/lib/sync/runner";

/**
 * GET /api/command-center
 * Pulls live data from Instantly + HubSpot via the sync runner.
 * Returns raw data only — Claude analysis is a separate POST to /api/command-center/analyze.
 * Split to avoid Netlify function timeout (data fetch + Claude in one request exceeded the limit).
 */
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Command center failed" },
      { status: 500 }
    );
  }
}
