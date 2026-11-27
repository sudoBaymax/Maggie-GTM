import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const videoStatusEnum = z.enum([
  "QUEUED",
  "GENERATING_AUDIO",
  "SWAPPING_AUDIO",
  "LIP_SYNCING",
  "CHECKING",
  "NEEDS_REVIEW",
  "APPROVED",
  "REJECTED",
  "SENDING",
  "SENT",
  "FAILED",
]);

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const status = searchParams.get("status") || "";
    const templateId = searchParams.get("templateId") || "";
    const limit = Math.min(parseInt(searchParams.get("limit") || "50"), 200);
    const offset = parseInt(searchParams.get("offset") || "0");

    const where: Record<string, unknown> = {};

    if (status) {
      const parsed = videoStatusEnum.safeParse(status);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid status filter", validStatuses: videoStatusEnum.options },
          { status: 400 }
        );
      }
      where.status = parsed.data;
    }

    if (templateId) {
      where.templateId = templateId;
    }

    const [videos, total] = await Promise.all([
      prisma.leadVideo.findMany({
        where,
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
            select: {
              name: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
      }),
      prisma.leadVideo.count({ where }),
    ]);

    return NextResponse.json({
      videos,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    });
  } catch (error) {
    console.error("List lead videos error:", error);
    return NextResponse.json(
      { error: "Failed to fetch lead videos" },
      { status: 500 }
    );
  }
}
