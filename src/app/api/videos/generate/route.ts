import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const generateSchema = z.object({
  templateId: z.string().min(1, "templateId is required"),
  leadIds: z.array(z.string()).min(1, "At least one leadId is required"),
  dryRun: z.boolean().default(false),
});

export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = generateSchema.parse(body);

    // Verify template exists
    const template = await prisma.videoTemplate.findUnique({
      where: { id: data.templateId },
    });
    if (!template) {
      return NextResponse.json(
        { error: "Video template not found" },
        { status: 404 }
      );
    }

    // Verify all leads exist
    const leads = await prisma.lead.findMany({
      where: { id: { in: data.leadIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        company: true,
        email: true,
      },
    });

    if (leads.length !== data.leadIds.length) {
      const foundIds = new Set(leads.map((l) => l.id));
      const missing = data.leadIds.filter((id) => !foundIds.has(id));
      return NextResponse.json(
        { error: "Some leads not found", missingIds: missing },
        { status: 404 }
      );
    }

    // Dry run: return what would be queued without creating records
    if (data.dryRun) {
      return NextResponse.json({
        queued: leads.length,
        leads: leads.map((l) => ({
          name: [l.firstName, l.lastName].filter(Boolean).join(" ") || l.email,
          company: l.company,
          email: l.email,
        })),
        dryRun: true,
      });
    }

    // Create LeadVideo records with QUEUED status
    const createdVideos = await prisma.$transaction(
      leads.map((lead) =>
        prisma.leadVideo.create({
          data: {
            templateId: data.templateId,
            leadId: lead.id,
            status: "QUEUED",
            generatedForId: session!.user.id,
          },
        })
      )
    );

    // Log activity
    await prisma.activityLog.create({
      data: {
        userId: session!.user.id,
        action: "QUEUE_VIDEO_GENERATION",
        entityType: "VideoTemplate",
        entityId: data.templateId,
        metadata: {
          templateName: template.name,
          leadCount: leads.length,
          videoIds: createdVideos.map((v) => v.id),
        },
      },
    });

    return NextResponse.json({
      queued: createdVideos.length,
      leads: leads.map((l) => ({
        name: [l.firstName, l.lastName].filter(Boolean).join(" ") || l.email,
        company: l.company,
        email: l.email,
      })),
      dryRun: false,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Queue video generation error:", error);
    return NextResponse.json(
      { error: "Failed to queue video generation" },
      { status: 500 }
    );
  }
}
