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
  const storedState = request.cookies.get("oauth_state_hubspot")?.value;

  if (!code || !state || state !== storedState) {
    return NextResponse.redirect(
      new URL("/connectors?error=invalid_state", request.url)
    );
  }

  const baseUrl = process.env.APP_URL || "http://localhost:3000";

  try {
    // Exchange code for tokens
    const tokenRes = await fetch("https://api.hubapi.com/oauth/v1/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.HUBSPOT_CLIENT_ID!,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
        redirect_uri: `${baseUrl}/api/connectors/callback/hubspot`,
        code,
      }),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      console.error("HubSpot token exchange failed:", err);
      return NextResponse.redirect(
        new URL("/connectors?error=hubspot_token_failed", request.url)
      );
    }

    const tokens = await tokenRes.json();

    // Get account info
    const infoRes = await fetch("https://api.hubapi.com/account-info/v3/details", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const info = infoRes.ok ? await infoRes.json() : null;

    // Store connector
    await prisma.connector.upsert({
      where: { connectorType: "hubspot" },
      update: {
        apiKey: tokens.access_token,
        oauthToken: tokens.refresh_token,
        config: {
          expiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
          tokenType: tokens.token_type,
        },
        status: "CONNECTED",
        account: info?.portalId ? `Portal ${info.portalId}` : "Connected",
        errorMessage: null,
        connectedById: session.user.id,
        connectedAt: new Date(),
        lastSyncAt: new Date(),
      },
      create: {
        connectorType: "hubspot",
        apiKey: tokens.access_token,
        oauthToken: tokens.refresh_token,
        config: {
          expiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
          tokenType: tokens.token_type,
        },
        status: "CONNECTED",
        account: info?.portalId ? `Portal ${info.portalId}` : "Connected",
        connectedById: session.user.id,
        connectedAt: new Date(),
      },
    });

    await prisma.activityLog.create({
      data: {
        userId: session.user.id,
        action: "CONNECT_TOOL",
        entityType: "Connector",
        entityId: "hubspot",
        metadata: { type: "hubspot", method: "oauth" },
      },
    });

    const response = NextResponse.redirect(
      new URL("/connectors?connected=hubspot", request.url)
    );
    response.cookies.delete("oauth_state_hubspot");
    return response;
  } catch (err) {
    console.error("HubSpot OAuth error:", err);
    return NextResponse.redirect(
      new URL("/connectors?error=hubspot_error", request.url)
    );
  }
}
