import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { runSync } from "@/lib/sync/runner";
import { z } from "zod";

const syncSchema = z.object({
  provider: z.enum(["instantly", "hubspot"]),
});

/**
 * POST /api/data/sync — Sync Now button
 * Admin only. Fetches live data from the specified provider.
 */
export async function POST(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = syncSchema.parse(body);
    const result = await runSync(data.provider);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "provider must be 'instantly' or 'hubspot'" },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
