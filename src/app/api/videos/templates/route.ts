import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createTemplateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  industry: z.string().optional(),
  fileUrl: z.string().url("Must be a valid URL"),
  durationMs: z.number().int().positive(),
  nameStartMs: z.number().int().min(0),
  nameEndMs: z.number().int().min(0),
  companyStartMs: z.number().int().min(0),
  companyEndMs: z.number().int().min(0),
  transcript: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = createTemplateSchema.parse(body);

    // Validate that timing ranges are logical
    if (data.nameEndMs <= data.nameStartMs) {
      return NextResponse.json(
        { error: "nameEndMs must be greater than nameStartMs" },
        { status: 400 }
      );
    }
    if (data.companyEndMs <= data.companyStartMs) {
      return NextResponse.json(
        { error: "companyEndMs must be greater than companyStartMs" },
        { status: 400 }
      );
    }
    if (data.nameEndMs > data.durationMs || data.companyEndMs > data.durationMs) {
      return NextResponse.json(
        { error: "Timing markers cannot exceed video duration" },
        { status: 400 }
      );
    }

    const template = await prisma.videoTemplate.create({
      data: {
        ...data,
        uploadedById: session!.user.id,
      },
    });

    return NextResponse.json(template, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Create video template error:", error);
    return NextResponse.json(
      { error: "Failed to create video template" },
      { status: 500 }
    );
  }
}

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const templates = await prisma.videoTemplate.findMany({
      include: {
        uploadedBy: { select: { name: true, email: true } },
        _count: { select: { videos: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ templates });
  } catch (error) {
    console.error("List video templates error:", error);
    return NextResponse.json(
      { error: "Failed to fetch video templates" },
      { status: 500 }
    );
  }
}
