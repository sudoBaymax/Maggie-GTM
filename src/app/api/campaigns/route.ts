import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createCampaignSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  sequences: z
    .array(
      z.object({
        stepNumber: z.number().int().min(1),
        subjectTemplate: z.string().min(1),
        bodyTemplate: z.string().min(1),
        delayDays: z.number().int().min(0).default(0),
      })
    )
    .optional(),
});

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const status = searchParams.get("status");

  const where: Record<string, unknown> = {};
  if (status) where.status = status;

  try {
    const campaigns = await prisma.campaign.findMany({
      where,
      include: {
        createdBy: { select: { name: true } },
        sequences: { orderBy: { stepNumber: "asc" } },
        _count: { select: { emails: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    // Add stats for each campaign
    const withStats = await Promise.all(
      campaigns.map(async (campaign) => {
        const [sent, replied, bounced, booked] = await Promise.all([
          prisma.campaignEmail.count({
            where: { campaignId: campaign.id, status: { not: "DRAFT" } },
          }),
          prisma.campaignEmail.count({
            where: { campaignId: campaign.id, repliedAt: { not: null } },
          }),
          prisma.campaignEmail.count({
            where: { campaignId: campaign.id, bouncedAt: { not: null } },
          }),
          prisma.campaignEmail.count({
            where: {
              campaignId: campaign.id,
              lead: { status: "BOOKED" },
            },
          }),
        ]);

        return {
          ...campaign,
          stats: {
            sent,
            replied,
            bounced,
            booked,
            replyRate: sent > 0 ? ((replied / sent) * 100).toFixed(1) : "0.0",
            bookingRate: sent > 0 ? ((booked / sent) * 100).toFixed(1) : "0.0",
          },
        };
      })
    );

    return NextResponse.json(withStats);
  } catch (error) {
    console.error("Campaigns API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch campaigns" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = createCampaignSchema.parse(body);

    const campaign = await prisma.campaign.create({
      data: {
        name: data.name,
        description: data.description,
        createdById: session.user.id,
        sequences: data.sequences
          ? {
              create: data.sequences.map((seq) => ({
                stepNumber: seq.stepNumber,
                subjectTemplate: seq.subjectTemplate,
                bodyTemplate: seq.bodyTemplate,
                delayDays: seq.delayDays,
              })),
            }
          : undefined,
      },
      include: { sequences: true },
    });

    await prisma.activityLog.create({
      data: {
        userId: session.user.id,
        action: "CREATE_CAMPAIGN",
        entityType: "Campaign",
        entityId: campaign.id,
        metadata: { name: campaign.name },
      },
    });

    return NextResponse.json(campaign, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Create campaign error:", error);
    return NextResponse.json(
      { error: "Failed to create campaign" },
      { status: 500 }
    );
  }
}
