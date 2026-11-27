import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limits = await prisma.sendLimit.findMany({
    orderBy: { domain: "asc" },
  });

  return NextResponse.json(limits);
}

const limitSchema = z.object({
  domain: z.string().min(1).includes("."),
  dailyLimit: z.number().int().min(1).max(500),
});

export async function POST(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = limitSchema.parse(body);

    const limit = await prisma.sendLimit.upsert({
      where: { domain: data.domain },
      update: { dailyLimit: data.dailyLimit },
      create: { domain: data.domain, dailyLimit: data.dailyLimit },
    });

    return NextResponse.json(limit);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Failed to set limit" }, { status: 500 });
  }
}
