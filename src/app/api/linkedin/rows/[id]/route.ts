import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Schema — all fields optional for partial update (inline edit)
// ---------------------------------------------------------------------------

const updateRowSchema = z
  .object({
    connectsSent: z.number().int().min(0).optional(),
    connectsAccepted: z.number().int().min(0).optional(),
    messagesSent: z.number().int().min(0).optional(),
    messagesSeen: z.number().int().min(0).optional(),
    reactions: z.number().int().min(0).optional(),
    replies: z.number().int().min(0).optional(),
    positiveReplies: z.number().int().min(0).optional(),
    videosSent: z.number().int().min(0).optional(),
    groupChats: z.number().int().min(0).optional(),
    meetingsBooked: z.number().int().min(0).optional(),
    notes: z.string().max(5000).nullable().optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// PUT /api/linkedin/rows/[id] — update a single row (inline editing)
// ---------------------------------------------------------------------------

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  try {
    const { id } = await params;

    // Verify row exists
    const existing = await prisma.linkedInWeeklyRow.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "LinkedIn row not found" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const data = updateRowSchema.parse(body);

    // Reject empty updates
    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 }
      );
    }

    const updated = await prisma.linkedInWeeklyRow.update({
      where: { id },
      data,
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    console.error("PUT /api/linkedin/rows/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update LinkedIn row" },
      { status: 500 }
    );
  }
}
