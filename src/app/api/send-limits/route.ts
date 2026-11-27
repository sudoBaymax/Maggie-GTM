import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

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

export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  const { domain, dailyLimit } = await request.json();
  if (!domain || !dailyLimit) {
    return NextResponse.json(
      { error: "domain and dailyLimit are required" },
      { status: 400 }
    );
  }

  const limit = await prisma.sendLimit.upsert({
    where: { domain },
    update: { dailyLimit },
    create: { domain, dailyLimit },
  });

  return NextResponse.json(limit);
}
