import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const createLeadSchema = z.object({
  email: z.string().email(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  company: z.string().optional(),
  title: z.string().optional(),
  linkedinUrl: z.string().url().optional().or(z.literal("")),
  phone: z.string().optional(),
  source: z.enum([
    "SALES_NAV",
    "LINKEDIN",
    "MANUAL",
    "IMPORT",
    "HUBSPOT",
    "WEBSITE",
    "REFERRAL",
  ]).optional(),
  qualityScore: z.number().min(1).max(100).optional(),
  qualityNotes: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "50");
  const search = searchParams.get("search") || "";
  const status = searchParams.get("status") || "";
  const source = searchParams.get("source") || "";

  const where: Record<string, unknown> = {};

  if (search) {
    where.OR = [
      { email: { contains: search, mode: "insensitive" } },
      { firstName: { contains: search, mode: "insensitive" } },
      { lastName: { contains: search, mode: "insensitive" } },
      { company: { contains: search, mode: "insensitive" } },
    ];
  }

  if (status) where.status = status;
  if (source) where.source = source;

  try {
    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          createdBy: { select: { name: true } },
          _count: { select: { campaignEmails: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.lead.count({ where }),
    ]);

    return NextResponse.json({
      leads,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Leads API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch leads" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = createLeadSchema.parse(body);

    // Check for duplicates
    const existing = await prisma.lead.findFirst({
      where: {
        email: data.email,
        ...(data.company && { company: data.company }),
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: "Duplicate lead",
          message: `A lead with email ${data.email}${
            data.company ? ` at ${data.company}` : ""
          } already exists`,
          existingLead: existing,
        },
        { status: 409 }
      );
    }

    const lead = await prisma.lead.create({
      data: {
        ...data,
        linkedinUrl: data.linkedinUrl || undefined,
        createdById: session.user.id,
      },
    });

    // Log activity
    await prisma.activityLog.create({
      data: {
        userId: session.user.id,
        action: "CREATE_LEAD",
        entityType: "Lead",
        entityId: lead.id,
        metadata: { email: lead.email, company: lead.company },
      },
    });

    return NextResponse.json(lead, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Create lead error:", error);
    return NextResponse.json(
      { error: "Failed to create lead" },
      { status: 500 }
    );
  }
}
