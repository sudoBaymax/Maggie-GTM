import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runSync } from "@/lib/sync/runner";

/**
 * GET /api/data?provider=instantly|hubspot
 * Live read-only fetch from the provider API using stored credentials.
 * Always returns JSON — never crashes to an HTML error page.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const provider = request.nextUrl.searchParams.get("provider");
    if (provider !== "instantly" && provider !== "hubspot") {
      return NextResponse.json(
        { error: "provider must be 'instantly' or 'hubspot'" },
        { status: 400 }
      );
    }

    const result = await runSync(provider);
    return NextResponse.json(result);
  } catch (err) {
    // Never let this route return an HTML error page
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Unknown server error",
        fetchedAt: new Date().toISOString(),
        durationMs: 0,
      },
      { status: 500 }
    );
  }
}
