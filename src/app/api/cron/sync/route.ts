import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runSync } from "@/lib/sync/runner";

/**
 * POST /api/cron/sync — Cron-triggered sync of all providers.
 * Authenticated via CRON_SECRET header or admin session.
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured" },
      { status: 503 }
    );
  }

  const provided =
    request.headers.get("x-cron-secret") ||
    request.headers.get("authorization")?.replace("Bearer ", "");

  if (!provided) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Timing-safe comparison
  const a = Buffer.from(cronSecret);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [instantlyResult, hubspotResult] = await Promise.all([
    runSync("instantly"),
    runSync("hubspot"),
  ]);

  return NextResponse.json({
    instantly: instantlyResult,
    hubspot: hubspotResult,
    syncedAt: new Date().toISOString(),
  });
}
