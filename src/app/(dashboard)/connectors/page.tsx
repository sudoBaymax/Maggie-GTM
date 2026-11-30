"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Check,
  ExternalLink,
  RefreshCw,
  Plug,
  AlertCircle,
  X,
  Loader2,
} from "lucide-react";

type ConnectorStatus = "CONNECTED" | "DISCONNECTED" | "ERROR" | "WARMING";

interface ConnectorDef {
  type: string;
  name: string;
  description: string;
  category: "email" | "crm" | "outreach" | "ai" | "mcp" | "analytics";
  icon: string;
  authType: "oauth" | "apikey" | "config" | "oauth_or_apikey";
  apiKeyLabel?: string;
  apiKeyPlaceholder?: string;
  configFields?: { key: string; label: string; placeholder: string }[];
  dependsOn?: string;
}

interface ConnectorState {
  status: ConnectorStatus;
  account?: string;
  errorMessage?: string;
  connectedAt?: string;
  lastSyncAt?: string;
}

/**
 * Full list of all connector definitions. Backend validation functions exist for
 * all types; the UI only displays the subset listed in VISIBLE_CONNECTOR_TYPES.
 * Per docs/rebuild-spec.md section 6: show Instantly, HubSpot, Gmail, LinkedIn
 * sheet token. Hide the rest until they are actively used.
 */
const CONNECTOR_DEFS: ConnectorDef[] = [
  {
    type: "gmail",
    name: "Gmail",
    description: "Send and receive campaign emails via Google Workspace",
    category: "email",
    icon: "G",
    authType: "oauth",
  },
  {
    type: "instantly",
    name: "Instantly",
    description: "Email warmup and high-volume sending infrastructure",
    category: "email",
    icon: "I",
    authType: "apikey",
    apiKeyLabel: "Instantly API Key",
    apiKeyPlaceholder: "Enter your Instantly API key",
  },
  {
    type: "hubspot",
    name: "HubSpot",
    description: "Sync contacts, deals, and activity to your CRM",
    category: "crm",
    icon: "H",
    authType: "oauth_or_apikey",
    apiKeyLabel: "Service Key or Private App Token",
    apiKeyPlaceholder: "Paste your HubSpot service key or private app token",
  },
  {
    type: "linkedin-token",
    name: "LinkedIn Sheet Token",
    description: "Write token for the LinkedIn outreach tracking sheet",
    category: "outreach",
    icon: "Li",
    authType: "apikey",
    apiKeyLabel: "LinkedIn Sheet Token",
    apiKeyPlaceholder: "Enter your LinkedIn sheet write token",
  },
  {
    type: "linkedin-sales-nav",
    name: "LinkedIn Sales Navigator",
    description: "Import leads and prospect data from Sales Nav",
    category: "outreach",
    icon: "Li",
    authType: "config",
    configFields: [
      { key: "account", label: "Sales Nav Account Email", placeholder: "you@magnihq.com" },
      { key: "cookie", label: "Session Cookie (li_at)", placeholder: "Paste your li_at cookie value" },
    ],
  },
  {
    type: "aimfox",
    name: "AimFox",
    description: "LinkedIn outreach automation and video delivery",
    category: "outreach",
    icon: "AF",
    authType: "apikey",
    apiKeyLabel: "AimFox API Key",
    apiKeyPlaceholder: "Enter your AimFox API key",
  },
  {
    type: "nooks",
    name: "Nooks",
    description: "Parallel dialer for cold calling at scale",
    category: "outreach",
    icon: "N",
    authType: "apikey",
    apiKeyLabel: "Nooks API Key",
    apiKeyPlaceholder: "Enter your Nooks API key",
  },
  {
    type: "sync",
    name: "Sync",
    description: "AI lip-sync for personalized video outreach",
    category: "ai",
    icon: "Sy",
    authType: "apikey",
    apiKeyLabel: "Sync API Key",
    apiKeyPlaceholder: "sync_...",
  },
  {
    type: "elevenlabs",
    name: "ElevenLabs",
    description: "Voice cloning for name and company audio generation",
    category: "ai",
    icon: "EL",
    authType: "apikey",
    apiKeyLabel: "ElevenLabs API Key",
    apiKeyPlaceholder: "xi_...",
  },
  {
    type: "claude",
    name: "Claude API",
    description: "AI agent for email drafting, lead scoring, and follow-up suggestions",
    category: "ai",
    icon: "C",
    authType: "apikey",
    apiKeyLabel: "Anthropic API Key",
    apiKeyPlaceholder: "sk-ant-api03-...",
  },
  {
    type: "mcp-maggie-stats",
    name: "Maggie Stats MCP",
    description: "Expose Maggie statistics to Claude via MCP protocol",
    category: "mcp",
    icon: "MS",
    authType: "config",
    configFields: [
      { key: "transport", label: "Transport", placeholder: "stdio or sse" },
      { key: "command", label: "Command (stdio)", placeholder: "npx maggie-mcp-stats" },
    ],
  },
  {
    type: "mcp-hubspot",
    name: "HubSpot MCP",
    description: "Query and update HubSpot CRM from Claude conversations",
    category: "mcp",
    icon: "HS",
    authType: "config",
    dependsOn: "hubspot",
    configFields: [
      { key: "transport", label: "Transport", placeholder: "stdio or sse" },
      { key: "command", label: "Command", placeholder: "npx @anthropic/hubspot-mcp" },
    ],
  },
  {
    type: "mcp-gmail",
    name: "Gmail MCP",
    description: "Read and send Maggie campaign emails from Claude",
    category: "mcp",
    icon: "GM",
    authType: "config",
    dependsOn: "gmail",
    configFields: [
      { key: "transport", label: "Transport", placeholder: "stdio or sse" },
      { key: "command", label: "Command", placeholder: "npx maggie-mcp-gmail" },
    ],
  },
  {
    type: "mcp-custom",
    name: "Custom MCP Server",
    description: "Connect any MCP-compatible server to Maggie",
    category: "mcp",
    icon: "+",
    authType: "config",
    configFields: [
      { key: "transport", label: "Transport", placeholder: "stdio or sse" },
      { key: "command", label: "Command (stdio)", placeholder: "npx your-mcp-server" },
      { key: "url", label: "URL (SSE)", placeholder: "http://localhost:3001/sse" },
    ],
  },
  {
    type: "calendly",
    name: "Calendly",
    description: "Track meeting bookings and sync calendar availability",
    category: "analytics",
    icon: "Ca",
    authType: "oauth",
  },
  {
    type: "cal-com",
    name: "Cal.com",
    description: "Open-source scheduling — track bookings from meeting links",
    category: "analytics",
    icon: "Cc",
    authType: "oauth",
  },
];

/**
 * Only these connector types are shown on the Connectors page.
 * Per docs/rebuild-spec.md section 6: Instantly, HubSpot, Gmail, LinkedIn sheet token.
 * All other definitions remain for backend validation but are hidden from the UI.
 */
const VISIBLE_CONNECTOR_TYPES = new Set([
  "gmail",
  "instantly",
  "hubspot",
  "linkedin-token",
]);

/** Visible connector definitions (filtered from CONNECTOR_DEFS). */
const VISIBLE_CONNECTORS = CONNECTOR_DEFS.filter((d) =>
  VISIBLE_CONNECTOR_TYPES.has(d.type)
);

/** Category tabs derived from visible connectors only. */
const categories = [
  { key: "all", label: "All" },
  ...Array.from(
    new Map(
      VISIBLE_CONNECTORS.map((d) => [
        d.category,
        { key: d.category, label: d.category.charAt(0).toUpperCase() + d.category.slice(1) },
      ])
    ).values()
  ),
];

function StatusBadge({ status }: { status: ConnectorStatus }) {
  switch (status) {
    case "CONNECTED":
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
          <Check className="w-3 h-3" /> Connected
        </span>
      );
    case "WARMING":
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
          <RefreshCw className="w-3 h-3" /> Warming
        </span>
      );
    case "ERROR":
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-red-700 bg-red-50 px-1.5 py-0.5 rounded">
          <AlertCircle className="w-3 h-3" /> Error
        </span>
      );
    default:
      return null;
  }
}

export default function ConnectorsPage() {
  const [activeCategory, setActiveCategory] = useState("all");
  const [states, setStates] = useState<Record<string, ConnectorState>>({});
  const [loading, setLoading] = useState(true);
  const [connectingType, setConnectingType] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchConnectors = useCallback(async () => {
    try {
      const res = await fetch("/api/connectors");
      const data = await res.json();

      const stateMap: Record<string, ConnectorState> = {};

      for (const c of data.connectors || []) {
        stateMap[c.connectorType] = {
          status: c.status,
          account: c.account,
          errorMessage: c.errorMessage,
          connectedAt: c.connectedAt,
          lastSyncAt: c.lastSyncAt,
        };
      }

      if (data.gmailConnection) {
        stateMap["gmail"] = {
          status: "CONNECTED",
          account: data.gmailConnection.email,
          connectedAt: data.gmailConnection.connectedAt,
          lastSyncAt: data.gmailConnection.lastSyncAt,
        };
      }

      setStates(stateMap);
    } catch (err) {
      console.error("Failed to fetch connectors:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount is intentional
  useEffect(() => { fetchConnectors(); }, [fetchConnectors]);

  const handleOAuthRedirect = (type: string) => {
    const oauthType = type === "cal-com" ? "calcom" : type;
    window.location.assign(`/api/connectors/oauth?type=${oauthType}`);
  };

  const handleConnect = async (def: ConnectorDef) => {
    if (def.authType === "oauth") {
      if (def.type === "gmail") return;
      handleOAuthRedirect(def.type);
      return;
    }
    // For oauth_or_apikey and apikey/config, show the modal
    setConnectingType(def.type);
    setFormValues({});
    setFormError("");
  };

  const handleSubmit = async () => {
    if (!connectingType) return;
    setSubmitting(true);
    setFormError("");

    const def = CONNECTOR_DEFS.find((d) => d.type === connectingType)!;

    const body: Record<string, unknown> = { connectorType: connectingType };

    if (def.authType === "apikey" || def.authType === "oauth_or_apikey") {
      const key = formValues.apiKey?.trim();
      if (!key) {
        setFormError("API key is required");
        setSubmitting(false);
        return;
      }
      body.apiKey = key;
    } else if (def.authType === "config") {
      const config: Record<string, string> = {};
      for (const field of def.configFields || []) {
        if (formValues[field.key]?.trim()) {
          config[field.key] = formValues[field.key].trim();
        }
      }
      body.config = config;
      if (formValues.apiKey?.trim()) body.apiKey = formValues.apiKey.trim();
    }

    try {
      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok) {
        setFormError(data.error || "Connection failed");
        setSubmitting(false);
        return;
      }

      setConnectingType(null);
      fetchConnectors();
    } catch {
      setFormError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisconnect = async (type: string) => {
    try {
      await fetch("/api/connectors", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectorType: type }),
      });
      fetchConnectors();
    } catch (err) {
      console.error("Disconnect failed:", err);
    }
  };

  const filtered =
    activeCategory === "all"
      ? VISIBLE_CONNECTORS
      : VISIBLE_CONNECTORS.filter((c) => c.category === activeCategory);

  const connectedCount = VISIBLE_CONNECTORS.filter(
    (d) => states[d.type]?.status === "CONNECTED"
  ).length;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-lg font-medium text-gray-900">Connectors</h1>
        <p className="text-xs text-gray-400 mt-0.5">
          {loading ? "Loading..." : `${connectedCount} of ${VISIBLE_CONNECTORS.length} connected`}
        </p>
      </div>

      {/* Category filter */}
      <div className="flex gap-1 mb-6 border-b border-gray-100">
        {categories.map((cat) => (
          <button
            key={cat.key}
            onClick={() => setActiveCategory(cat.key)}
            className={`px-3 py-2 text-[13px] transition-colors border-b-2 -mb-px ${
              activeCategory === cat.key
                ? "border-black text-gray-900"
                : "border-transparent text-gray-400 hover:text-gray-600"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Connector list */}
      <div className="space-y-2">
        {filtered.map((def) => {
          const state = states[def.type];
          const isConnected = state?.status === "CONNECTED";
          const isWarming = state?.status === "WARMING";
          const hasError = state?.status === "ERROR";
          const depMissing = def.dependsOn && states[def.dependsOn]?.status !== "CONNECTED";

          return (
            <div
              key={def.type}
              className={`flex items-center gap-4 p-3 border rounded-md transition-colors ${
                isConnected
                  ? "border-gray-200 bg-white"
                  : "border-gray-100 hover:border-gray-200"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  isConnected
                    ? "bg-gray-900 text-white"
                    : "bg-gray-100 text-gray-400"
                }`}
              >
                {def.icon}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-gray-900">
                    {def.name}
                  </span>
                  {state && <StatusBadge status={state.status} />}
                </div>
                <p className="text-xs text-gray-400 mt-0.5 truncate">
                  {def.description}
                </p>
                {state?.account && (
                  <p className="text-[10px] text-gray-300 mt-0.5">
                    {state.account}
                    {state.lastSyncAt &&
                      ` · Last sync ${new Date(state.lastSyncAt).toLocaleDateString()}`}
                  </p>
                )}
                {hasError && state?.errorMessage && (
                  <p className="text-[10px] text-red-400 mt-0.5">
                    {state.errorMessage}
                  </p>
                )}
                {depMissing && (
                  <p className="text-[10px] text-amber-500 mt-0.5">
                    Requires {CONNECTOR_DEFS.find((d) => d.type === def.dependsOn)?.name} connection first
                  </p>
                )}
              </div>

              <div className="shrink-0">
                {isConnected ? (
                  <button
                    onClick={() => handleDisconnect(def.type)}
                    className="text-[12px] text-gray-400 hover:text-red-500 transition-colors px-2 py-1 rounded-md hover:bg-gray-50"
                  >
                    Disconnect
                  </button>
                ) : def.type === "gmail" ? (
                  <span className="text-[11px] text-gray-300">
                    Via Google Sign-In
                  </span>
                ) : depMissing ? (
                  <span className="text-[11px] text-gray-300">Blocked</span>
                ) : (
                  <button
                    onClick={() => handleConnect(def)}
                    className="text-[12px] text-gray-900 bg-gray-100 hover:bg-gray-200 transition-colors px-3 py-1 rounded-md font-medium flex items-center gap-1"
                  >
                    {def.authType === "oauth" ? (
                      <><ExternalLink className="w-3 h-3" /> Sign in</>
                    ) : def.authType === "oauth_or_apikey" ? (
                      <><ExternalLink className="w-3 h-3" /> Connect</>
                    ) : (
                      <><Plug className="w-3 h-3" /> Connect</>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Connect modal */}
      {connectingType && (() => {
        const def = CONNECTOR_DEFS.find((d) => d.type === connectingType)!;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-md border border-gray-200 w-full max-w-md p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded bg-gray-100 flex items-center justify-center text-[10px] font-bold text-gray-500">
                    {def.icon}
                  </div>
                  <h2 className="text-sm font-medium text-gray-900">
                    Connect {def.name}
                  </h2>
                </div>
                <button
                  onClick={() => setConnectingType(null)}
                  className="p-1 text-gray-400 hover:text-gray-600 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div className="p-2 mb-3 rounded bg-red-50 text-red-700 text-xs">
                  {formError}
                </div>
              )}

              {/* OAuth option for dual-mode connectors */}
              {def.authType === "oauth_or_apikey" && (
                <div className="mb-4">
                  <button
                    onClick={() => {
                      setConnectingType(null);
                      handleOAuthRedirect(def.type);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-black text-white text-[13px] font-medium rounded-md hover:bg-gray-900 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Sign in with {def.name}
                  </button>
                  <div className="relative my-4">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-gray-200" />
                    </div>
                    <div className="relative flex justify-center">
                      <span className="bg-white px-2 text-[11px] text-gray-300">
                        or use a private app token
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {(def.authType === "apikey" || def.authType === "oauth_or_apikey") && (
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">
                      {def.apiKeyLabel || "API Key"}
                    </label>
                    <input
                      type="password"
                      value={formValues.apiKey || ""}
                      onChange={(e) =>
                        setFormValues({ ...formValues, apiKey: e.target.value })
                      }
                      placeholder={def.apiKeyPlaceholder}
                      className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
                      autoFocus
                    />
                  </div>
                )}

                {def.authType === "config" &&
                  def.configFields?.map((field) => (
                    <div key={field.key}>
                      <label className="block text-xs text-gray-500 mb-1">
                        {field.label}
                      </label>
                      <input
                        type={field.key === "cookie" ? "password" : "text"}
                        value={formValues[field.key] || ""}
                        onChange={(e) =>
                          setFormValues({
                            ...formValues,
                            [field.key]: e.target.value,
                          })
                        }
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
                      />
                    </div>
                  ))}
              </div>

              <div className="flex items-center justify-end gap-2 mt-5">
                <button
                  onClick={() => setConnectingType(null)}
                  className="px-3 py-1.5 text-[13px] text-gray-500 hover:text-gray-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="px-4 py-1.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {submitting && <Loader2 className="w-3 h-3 animate-spin" />}
                  {submitting ? "Connecting..." : "Connect"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MCP info box hidden: MCP connectors are not visible in the current spec */}
    </div>
  );
}
