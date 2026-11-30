import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Constant-time string comparison.
 * Returns false for mismatched lengths without leaking timing.
 */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Authorize a write request: accepts either a valid session with ADMIN role
 * OR the dedicated write token in the x-linkedin-token header.
 * Fail closed: if LINKEDIN_WRITE_TOKEN is not set, token auth is unavailable;
 * if no session either, reject. Session-authenticated VIEWER users cannot write.
 */
async function authorizeWrite(
  req: NextRequest
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  // Try session auth first — require ADMIN role for writes
  const session = await auth();
  if (session?.user) {
    const role = (session.user as Record<string, unknown>).role;
    if (role !== "ADMIN") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Admin access required to write LinkedIn data" },
          { status: 403 },
        ),
      };
    }
    return { ok: true };
  }

  // Try token auth
  const expected = process.env.LINKEDIN_WRITE_TOKEN;
  if (!expected) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "LINKEDIN_WRITE_TOKEN is not configured" },
        { status: 503 }
      ),
    };
  }

  const provided = req.headers.get("x-linkedin-token");
  if (!provided || !safeEqual(provided, expected)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const querySchema = z.object({
  from: z
    .string()
    .regex(ISO_DATE_RE, "from must be YYYY-MM-DD")
    .optional(),
  to: z
    .string()
    .regex(ISO_DATE_RE, "to must be YYYY-MM-DD")
    .optional(),
  campaign: z.string().max(200).optional(),
});

const upsertRowSchema = z.object({
  date: z.string().regex(ISO_DATE_RE, "date must be YYYY-MM-DD"),
  campaign: z.string().min(1).max(200),
  connectsSent: z.number().int().min(0).default(0),
  connectsAccepted: z.number().int().min(0).default(0),
  messagesSent: z.number().int().min(0).default(0),
  messagesSeen: z.number().int().min(0).default(0),
  reactions: z.number().int().min(0).default(0),
  replies: z.number().int().min(0).default(0),
  positiveReplies: z.number().int().min(0).default(0),
  videosSent: z.number().int().min(0).default(0),
  groupChats: z.number().int().min(0).default(0),
  meetingsBooked: z.number().int().min(0).default(0),
  notes: z.string().max(5000).nullable().optional(),
});

// ---------------------------------------------------------------------------
// GET /api/linkedin/rows
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  // Auth: session required for reads
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const params = Object.fromEntries(request.nextUrl.searchParams.entries());
    const filters = querySchema.parse(params);

    // Build Prisma where clause
    const where: Record<string, unknown> = {};

    if (filters.from || filters.to) {
      const dateFilter: Record<string, Date> = {};
      if (filters.from) dateFilter.gte = new Date(filters.from);
      if (filters.to) dateFilter.lte = new Date(filters.to);
      where.date = dateFilter;
    }

    if (filters.campaign) {
      where.campaign = filters.campaign;
    }

    const rows = await prisma.linkedInWeeklyRow.findMany({
      where,
      orderBy: { date: "desc" },
    });

    return NextResponse.json(rows);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    console.error("GET /api/linkedin/rows error:", err);
    return NextResponse.json(
      { error: "Failed to fetch LinkedIn rows" },
      { status: 500 }
    );
  }
}

// ---------------------------------------------------------------------------
// POST /api/linkedin/rows — upsert (idempotent on date + campaign)
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  const authResult = await authorizeWrite(request);
  if (!authResult.ok) return authResult.response;

  try {
    const body = await request.json();
    const data = upsertRowSchema.parse(body);

    const dateValue = new Date(data.date);

    const row = await prisma.linkedInWeeklyRow.upsert({
      where: {
        date_campaign: {
          date: dateValue,
          campaign: data.campaign,
        },
      },
      update: {
        connectsSent: data.connectsSent,
        connectsAccepted: data.connectsAccepted,
        messagesSent: data.messagesSent,
        messagesSeen: data.messagesSeen,
        reactions: data.reactions,
        replies: data.replies,
        positiveReplies: data.positiveReplies,
        videosSent: data.videosSent,
        groupChats: data.groupChats,
        meetingsBooked: data.meetingsBooked,
        notes: data.notes ?? undefined,
      },
      create: {
        date: dateValue,
        campaign: data.campaign,
        connectsSent: data.connectsSent,
        connectsAccepted: data.connectsAccepted,
        messagesSent: data.messagesSent,
        messagesSeen: data.messagesSeen,
        reactions: data.reactions,
        replies: data.replies,
        positiveReplies: data.positiveReplies,
        videosSent: data.videosSent,
        groupChats: data.groupChats,
        meetingsBooked: data.meetingsBooked,
        notes: data.notes ?? null,
      },
    });

    return NextResponse.json(row, { status: 200 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    console.error("POST /api/linkedin/rows error:", err);
    return NextResponse.json(
      { error: "Failed to upsert LinkedIn row" },
      { status: 500 }
    );
  }
}
