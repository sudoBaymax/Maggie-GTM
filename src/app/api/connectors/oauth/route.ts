import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import crypto from "crypto";

const OAUTH_CONFIGS: Record<string, {
  authUrl: string;
  scopes: string[];
  clientIdEnv: string;
  callbackPath: string;
}> = {
  hubspot: {
    authUrl: "https://app.hubspot.com/oauth/authorize",
    scopes: [
      "crm.objects.contacts.read",
      "crm.objects.contacts.write",
      "crm.objects.deals.read",
      "crm.objects.deals.write",
      "crm.objects.companies.read",
      "crm.schemas.contacts.read",
    ],
    clientIdEnv: "HUBSPOT_CLIENT_ID",
    callbackPath: "/api/connectors/callback/hubspot",
  },
  calendly: {
    authUrl: "https://auth.calendly.com/oauth/authorize",
    scopes: ["default"],
    clientIdEnv: "CALENDLY_CLIENT_ID",
    callbackPath: "/api/connectors/callback/calendly",
  },
  calcom: {
    authUrl: "https://app.cal.com/auth/oauth2/authorize",
    scopes: ["READ_BOOKING", "READ_PROFILE"],
    clientIdEnv: "CALCOM_CLIENT_ID",
    callbackPath: "/api/connectors/callback/calcom",
  },
};

/**
 * GET /api/connectors/oauth?type=hubspot
 * Redirects the user to the OAuth provider's authorization page
 */
export async function GET(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const type = request.nextUrl.searchParams.get("type");
  if (!type || !OAUTH_CONFIGS[type]) {
    return NextResponse.json({ error: "Invalid connector type" }, { status: 400 });
  }

  const config = OAUTH_CONFIGS[type];
  const clientId = process.env[config.clientIdEnv];

  if (!clientId) {
    return NextResponse.json(
      { error: `${type} OAuth not configured. Set ${config.clientIdEnv} in .env` },
      { status: 500 }
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const baseUrl = process.env.APP_URL || "http://localhost:3000";
  const redirectUri = `${baseUrl}${config.callbackPath}`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: config.scopes.join(" "),
    response_type: "code",
    state,
  });

  const authorizationUrl = `${config.authUrl}?${params.toString()}`;

  // Store state in a cookie for CSRF validation
  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set(`oauth_state_${type}`, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });

  return response;
}
