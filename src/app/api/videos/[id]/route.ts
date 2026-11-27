import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const reviewSchema = z.object({
  action: z.enum(["approve", "reject"]),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = reviewSchema.parse(body);

    // Verify video exists
    const video = await prisma.leadVideo.findUnique({
      where: { id },
    });
    if (!video) {
      return NextResponse.json(
        { error: "Lead video not found" },
        { status: 404 }
      );
    }

    if (video.status !== "NEEDS_REVIEW") {
      return NextResponse.json(
        { error: `Cannot review a video with status "${video.status}"` },
        { status: 400 }
      );
    }

    const newStatus = data.action === "approve" ? "APPROVED" : "REJECTED";

    const updatedVideo = await prisma.leadVideo.update({
      where: { id },
      data: {
        status: newStatus,
        reviewedAt: new Date(),
      },
      include: {
        lead: {
          select: {
            firstName: true,
            lastName: true,
            company: true,
            email: true,
          },
        },
        template: {
          select: { name: true },
        },
      },
    });

    // Log activity
    await prisma.activityLog.create({
      data: {
        userId: session!.user.id,
        action: data.action === "approve" ? "APPROVE_VIDEO" : "REJECT_VIDEO",
        entityType: "LeadVideo",
        entityId: id,
        metadata: {
          leadEmail: updatedVideo.lead.email,
          templateName: updatedVideo.template.name,
          previousStatus: video.status,
        },
      },
    });

    return NextResponse.json(updatedVideo);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Review video error:", error);
    return NextResponse.json(
      { error: "Failed to review video" },
      { status: 500 }
    );
  }
}
