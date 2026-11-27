import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const storedState = request.cookies.get("oauth_state_calcom")?.value;

  if (!code || !state || state !== storedState) {
    return NextResponse.redirect(
      new URL("/connectors?error=invalid_state", request.url)
    );
  }

  const baseUrl = process.env.APP_URL || "http://localhost:3000";

  try {
    const tokenRes = await fetch("https://app.cal.com/api/auth/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.CALCOM_CLIENT_ID!,
        client_secret: process.env.CALCOM_CLIENT_SECRET!,
        redirect_uri: `${baseUrl}/api/connectors/callback/calcom`,
        code,
      }),
    });

    if (!tokenRes.ok) {
      console.error("Cal.com token exchange failed:", await tokenRes.text());
      return NextResponse.redirect(
        new URL("/connectors?error=calcom_token_failed", request.url)
      );
    }

    const tokens = await tokenRes.json();

    // Get user info
    const userRes = await fetch("https://api.cal.com/v2/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const userData = userRes.ok ? await userRes.json() : null;
    const accountName = userData?.data?.name || "Connected";

    await prisma.connector.upsert({
      where: { connectorType: "cal-com" },
      update: {
        apiKey: tokens.access_token,
        config: {
          refreshToken: tokens.refresh_token,
          expiresIn: tokens.expires_in,
        },
        status: "CONNECTED",
        account: accountName,
        errorMessage: null,
        connectedById: session.user.id,
        connectedAt: new Date(),
        lastSyncAt: new Date(),
      },
      create: {
        connectorType: "cal-com",
        apiKey: tokens.access_token,
        config: {
          refreshToken: tokens.refresh_token,
          expiresIn: tokens.expires_in,
        },
        status: "CONNECTED",
        account: accountName,
        connectedById: session.user.id,
        connectedAt: new Date(),
      },
    });

    await prisma.activityLog.create({
      data: {
        userId: session.user.id,
        action: "CONNECT_TOOL",
        entityType: "Connector",
        entityId: "cal-com",
        metadata: { type: "cal-com", method: "oauth" },
      },
    });

    const response = NextResponse.redirect(
      new URL("/connectors?connected=calcom", request.url)
    );
    response.cookies.delete("oauth_state_calcom");
    return response;
  } catch (err) {
    console.error("Cal.com OAuth error:", err);
    return NextResponse.redirect(
      new URL("/connectors?error=calcom_error", request.url)
    );
  }
}
