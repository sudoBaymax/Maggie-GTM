import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Week calculation helpers — Monday-based weeks, America/New_York timezone
// ---------------------------------------------------------------------------

/**
 * Returns the Monday 00:00 ET of the current week as a UTC Date (date-only,
 * no time component). Using the ET timezone matches how Joseph thinks about
 * "this week" when looking at the Email tab.
 */
function getCurrentWeekStart(): Date {
  // "now" in ET
  const nowET = new Date(
    new Date().toLocaleString("en-US", { timeZone: "America/New_York" })
  );
  const day = nowET.getDay(); // 0 = Sunday … 6 = Saturday
  // Monday = 1; shift Sunday (0) to 7 so the offset is always positive
  const offset = (day === 0 ? 7 : day) - 1;
  const monday = new Date(nowET);
  monday.setDate(monday.getDate() - offset);
  // Zero out time — we store DATE only
  monday.setHours(0, 0, 0, 0);
  // Build a UTC date-only value (DATE column in Postgres)
  return new Date(
    Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())
  );
}

// ---------------------------------------------------------------------------
// GET /api/email/notes
// Returns the current week's note + 4 most recent previous weeks.
// ---------------------------------------------------------------------------

export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  const weekStart = getCurrentWeekStart();

  // Current week's note (may not exist yet)
  const current = await prisma.weeklyNote.findUnique({
    where: { weekStart },
  });

  // 4 most recent previous weeks (strictly before current week)
  const previous = await prisma.weeklyNote.findMany({
    where: { weekStart: { lt: weekStart } },
    orderBy: { weekStart: "desc" },
    take: 4,
  });

  return NextResponse.json({
    current: current ?? { weekStart: weekStart.toISOString(), body: "", updatedBy: null, updatedAt: null },
    previous,
  });
}

// ---------------------------------------------------------------------------
// PUT /api/email/notes
// Upsert the current week's note. Auth required.
// ---------------------------------------------------------------------------

const putSchema = z.object({
  body: z.string().max(10_000, "Note body must be 10 000 characters or fewer"),
});

export async function PUT(request: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  let parsed;
  try {
    const raw = await request.json();
    parsed = putSchema.parse(raw);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const weekStart = getCurrentWeekStart();
  const updatedBy =
    session!.user.name || session!.user.email || "unknown";

  const note = await prisma.weeklyNote.upsert({
    where: { weekStart },
    update: {
      body: parsed.body,
      updatedBy,
    },
    create: {
      weekStart,
      body: parsed.body,
      updatedBy,
    },
  });

  return NextResponse.json(note);
}
