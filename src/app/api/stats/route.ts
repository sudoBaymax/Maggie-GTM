import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getOrgStats, getPerUserStats, findDuplicateLeads, getWeeklyVolume } from "@/lib/stats";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const view = searchParams.get("view") || "org"; // org | users | duplicates | weekly
  const userId = searchParams.get("userId");
  const dateFrom = searchParams.get("dateFrom");
  const dateTo = searchParams.get("dateTo");

  const from = dateFrom ? new Date(dateFrom) : undefined;
  const to = dateTo ? new Date(dateTo) : undefined;

  try {
    switch (view) {
      case "org":
        return NextResponse.json(await getOrgStats(from, to));
      case "users":
        return NextResponse.json(await getPerUserStats(from, to));
      case "duplicates":
        return NextResponse.json(await findDuplicateLeads());
      case "weekly":
        return NextResponse.json(
          await getWeeklyVolume(userId || undefined, 12)
        );
      default:
        return NextResponse.json({ error: "Invalid view" }, { status: 400 });
    }
  } catch (error) {
    console.error("Stats API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch stats" },
      { status: 500 }
    );
  }
}
