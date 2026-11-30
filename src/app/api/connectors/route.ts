import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import { z } from "zod";

/**
 * GET /api/connectors — list all connectors with their status
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let connectors;
  try {
    connectors = await prisma.connector.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        connectorType: true,
        status: true,
        account: true,
        config: true,
        errorMessage: true,
        connectedAt: true,
        lastSyncAt: true,
        apiKey: true,
      },
    });
  } catch {
    // If the entire query fails (e.g. all rows have bad encryption),
    // fall back to a raw query that skips decryption
    connectors = await prisma.connector.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        connectorType: true,
        status: true,
        account: true,
        config: true,
        errorMessage: true,
        connectedAt: true,
        lastSyncAt: true,
      },
    });
  }

  // Surface decryption failures as a status message; never send apiKey to client
  const sanitized = connectors.map((c) => {
    const { apiKey, ...rest } = c as Record<string, unknown>;
    if (apiKey === DECRYPTION_FAILED) {
      return {
        ...rest,
        status: "ERROR",
        errorMessage: "Encryption key mismatch — reconnect this integration to fix it",
      };
    }
    return rest;
  });

  // Also check Gmail connection status from the dedicated table
  const gmailConnection = await prisma.gmailConnection.findUnique({
    where: { userId: session.user.id },
    select: { email: true, connectedAt: true, lastSyncAt: true },
  });

  return NextResponse.json({ connectors: sanitized, gmailConnection });
}

const connectSchema = z.object({
  connectorType: z.string().min(1),
  apiKey: z.string().optional(),
  config: z.record(z.string(), z.string()).optional(),
});

/**
 * POST /api/connectors — connect a new tool
 */
export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = connectSchema.parse(body);

    // Validate the connection based on type
    const validation = await validateConnection(
      data.connectorType,
      data.apiKey,
      data.config
    );

    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      );
    }

    const connector = await prisma.connector.upsert({
      where: { connectorType: data.connectorType },
      update: {
        apiKey: data.apiKey || null,
        ...(data.config ? { config: data.config } : {}),
        status: "CONNECTED",
        account: validation.account || null,
        errorMessage: null,
        connectedById: session!.user.id,
        connectedAt: new Date(),
        lastSyncAt: new Date(),
      },
      create: {
        connectorType: data.connectorType,
        apiKey: data.apiKey || null,
        ...(data.config ? { config: data.config } : {}),
        status: "CONNECTED",
        account: validation.account || null,
        connectedById: session!.user.id,
        connectedAt: new Date(),
      },
    });

    await prisma.activityLog.create({
      data: {
        userId: session!.user.id,
        action: "CONNECT_TOOL",
        entityType: "Connector",
        entityId: connector.id,
        metadata: { type: data.connectorType, account: validation.account },
      },
    });

    return NextResponse.json({
      id: connector.id,
      connectorType: connector.connectorType,
      status: connector.status,
      account: connector.account,
      connectedAt: connector.connectedAt,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    console.error("Connect error:", err);
    return NextResponse.json(
      { error: "Failed to connect" },
      { status: 500 }
    );
  }
}

const disconnectSchema = z.object({
  connectorType: z.string().min(1, "connectorType is required"),
});

/**
 * DELETE /api/connectors — disconnect a tool
 */
export async function DELETE(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  let data: z.infer<typeof disconnectSchema>;
  try {
    const body = await request.json();
    data = disconnectSchema.parse(body);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "connectorType is required" },
      { status: 400 }
    );
  }

  const { connectorType } = data;

  // Use updateMany to avoid triggering decryption on findUnique
  // (the old key may have been encrypted with a different ENCRYPTION_KEY)
  const result = await prisma.connector.updateMany({
    where: { connectorType },
    data: {
      status: "DISCONNECTED",
      apiKey: null,
      oauthToken: null,
      errorMessage: null,
    },
  });

  if (result.count === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await prisma.activityLog.create({
    data: {
      userId: session!.user.id,
      action: "DISCONNECT_TOOL",
      entityType: "Connector",
      entityId: connectorType,
      metadata: { type: connectorType },
    },
  });

  return NextResponse.json({ success: true });
}

// --- Validation per connector type ---

async function validateConnection(
  type: string,
  apiKey?: string,
  config?: Record<string, unknown>
): Promise<{ success: boolean; error?: string; account?: string }> {
  switch (type) {
    case "hubspot":
      return validateHubSpot(apiKey);
    case "claude":
      return validateClaude(apiKey);
    case "instantly":
      return validateInstantly(apiKey);
    case "calendly":
      return validateCalendly(apiKey);
    case "cal-com":
      return validateCalCom(apiKey);
    case "nooks":
      return validateNooks(apiKey);
    case "sync":
      return validateSync(apiKey);
    case "elevenlabs":
      return validateElevenLabs(apiKey);
    case "linkedin-token":
      return validateLinkedInToken(apiKey);
    case "linkedin-sales-nav":
    case "aimfox":
      // These don't have public APIs — store config/cookie for now
      return { success: true, account: (config?.account as string) || "Configured" };
    case "mcp-maggie-stats":
    case "mcp-hubspot":
    case "mcp-gmail":
    case "mcp-custom":
      return validateMcp(config);
    default:
      return { success: false, error: `Unknown connector type: ${type}` };
  }
}

async function validateHubSpot(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  try {
    const res = await fetch("https://api.hubapi.com/crm/v3/objects/contacts?limit=1", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { success: false, error: "Invalid HubSpot API key" };
    // Get portal info
    const infoRes = await fetch("https://api.hubapi.com/account-info/v3/details", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    const info = infoRes.ok ? await infoRes.json() : null;
    return { success: true, account: info?.portalId ? `Portal ${info.portalId}` : "Connected" };
  } catch {
    return { success: false, error: "Could not reach HubSpot API" };
  }
}

async function validateClaude(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  if (!apiKey.startsWith("sk-ant-")) {
    return { success: false, error: "Invalid API key format (should start with sk-ant-)" };
  }
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1,
        messages: [{ role: "user", content: "hi" }],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401) return { success: false, error: "Invalid API key" };
    return { success: true, account: "Anthropic API" };
  } catch {
    return { success: false, error: "Could not reach Anthropic API" };
  }
}

async function validateInstantly(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  try {
    const res = await fetch("https://api.instantly.ai/api/v2/accounts?limit=1", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      let msg = `Instantly returned ${res.status}`;
      try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch {}
      return { success: false, error: msg };
    }
    const data = await res.json();
    const items = Array.isArray(data) ? data : data?.items || data?.data || [];
    const count = Array.isArray(items) ? items.length : 0;
    return { success: true, account: `${count} email account${count !== 1 ? "s" : ""}` };
  } catch {
    return { success: false, error: "Could not reach Instantly API" };
  }
}

async function validateCalendly(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  try {
    const res = await fetch("https://api.calendly.com/users/me", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { success: false, error: "Invalid Calendly token" };
    const data = await res.json();
    return { success: true, account: data.resource?.name || "Connected" };
  } catch {
    return { success: false, error: "Could not reach Calendly API" };
  }
}

async function validateCalCom(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  try {
    // Use Authorization header instead of query parameter (CLAUDE.md 4.3:
    // "Never accept secrets in query parameters — they end up in logs").
    // Cal.com v2 API accepts Bearer token in the Authorization header.
    const res = await fetch("https://api.cal.com/v2/me", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "cal-api-version": "2024-08-13",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { success: false, error: "Invalid Cal.com API key" };
    const data = await res.json();
    return { success: true, account: data.data?.name || data.user?.name || "Connected" };
  } catch {
    return { success: false, error: "Could not reach Cal.com API" };
  }
}

async function validateNooks(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  // Nooks doesn't have a standard public API validation endpoint
  // Store the key and mark as connected
  return { success: true, account: "Nooks Dialer" };
}

async function validateSync(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  try {
    const res = await fetch("https://api.sync.so/v2/status", {
      headers: { "x-api-key": apiKey },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401) return { success: false, error: "Invalid Sync API key" };
    return { success: true, account: "Sync.so" };
  } catch {
    return { success: false, error: "Could not reach Sync API" };
  }
}

async function validateElevenLabs(apiKey?: string) {
  if (!apiKey) return { success: false, error: "API key is required" };
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user", {
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { success: false, error: "Invalid ElevenLabs API key" };
    const data = await res.json();
    return { success: true, account: data.subscription?.tier || "Connected" };
  } catch {
    return { success: false, error: "Could not reach ElevenLabs API" };
  }
}

/** LinkedIn sheet token — no public API to validate; just store it (like Nooks). */
async function validateLinkedInToken(apiKey?: string) {
  if (!apiKey) return { success: false, error: "LinkedIn sheet token is required" };
  return { success: true, account: "LinkedIn Sheet" };
}

function validateMcp(config?: Record<string, unknown>) {
  if (!config) return { success: false, error: "MCP server configuration is required" };
  const transport = config.transport as string;
  if (!transport) return { success: false, error: "Transport type is required (stdio or sse)" };
  if (transport === "stdio" && !config.command) {
    return { success: false, error: "Command is required for stdio transport" };
  }
  if (transport === "sse" && !config.url) {
    return { success: false, error: "URL is required for SSE transport" };
  }
  return { success: true, account: `${transport} transport` };
}
