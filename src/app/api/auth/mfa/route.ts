import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";

/**
 * GET /api/auth/mfa - Generate MFA setup (secret + QR code)
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { mfaEnabled: true, email: true },
  });

  if (user?.mfaEnabled) {
    return NextResponse.json({ error: "MFA is already enabled" }, { status: 400 });
  }

  const secret = generateSecret();
  const otpAuthUrl = generateURI({
    issuer: "Maggie GTM",
    label: user!.email,
    secret: secret,
  });

  const qrCodeUrl = await QRCode.toDataURL(otpAuthUrl);

  // Store secret temporarily (not yet verified)
  await prisma.user.update({
    where: { id: session.user.id },
    data: { mfaSecret: secret },
  });

  return NextResponse.json({ qrCodeUrl, secret });
}

/**
 * POST /api/auth/mfa - Verify and enable MFA
 */
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { code } = await request.json();
  if (!code) {
    return NextResponse.json({ error: "Code is required" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { mfaSecret: true },
  });

  if (!user?.mfaSecret) {
    return NextResponse.json(
      { error: "MFA setup not initiated" },
      { status: 400 }
    );
  }

  const isValid = verifySync({ token: code, secret: user.mfaSecret });

  if (!isValid) {
    return NextResponse.json({ error: "Invalid code" }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { mfaEnabled: true },
  });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      action: "ENABLE_MFA",
      entityType: "User",
      entityId: session.user.id,
    },
  });

  return NextResponse.json({ success: true });
}

/**
 * DELETE /api/auth/mfa - Disable MFA
 */
export async function DELETE() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { mfaEnabled: false, mfaSecret: null },
  });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      action: "DISABLE_MFA",
      entityType: "User",
      entityId: session.user.id,
    },
  });

  return NextResponse.json({ success: true });
}
