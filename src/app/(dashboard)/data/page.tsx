"use client";

import { useState } from "react";
import { RefreshCw, Loader2, AlertCircle } from "lucide-react";

interface ProviderData {
  provider: string;
  error?: string;
  campaigns?: { data?: unknown; error?: string };
  accounts?: { data?: unknown; error?: string };
  emails?: { data?: unknown; error?: string };
  contacts?: { data?: unknown; error?: string };
  deals?: { data?: unknown; error?: string };
}

export default function DataPage() {
  const [instantly, setInstantly] = useState<ProviderData | null>(null);
  const [hubspot, setHubspot] = useState<ProviderData | null>(null);
  const [loadingInstantly, setLoadingInstantly] = useState(false);
  const [loadingHubspot, setLoadingHubspot] = useState(false);

  const fetchProvider = async (provider: "instantly" | "hubspot") => {
    const setLoading = provider === "instantly" ? setLoadingInstantly : setLoadingHubspot;
    const setData = provider === "instantly" ? setInstantly : setHubspot;
    setLoading(true);
    try {
      const res = await fetch(`/api/data?provider=${provider}`);
      const text = await res.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { error: `Server returned non-JSON response (${res.status}): ${text.slice(0, 100)}` };
      }
      // runSync returns { success, data: {...}, error? }
      // Unwrap: if it has a data field with the provider data, use that
      if (parsed.success && parsed.data) {
        setData({ provider, ...parsed.data });
      } else if (parsed.error) {
        setData({ provider, error: parsed.error });
      } else {
        setData({ provider, ...parsed });
      }
    } catch (err) {
      setData({ provider, error: err instanceof Error ? err.message : "Network error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-lg font-medium text-gray-900">Live Data</h1>
        <p className="text-xs text-gray-400 mt-0.5">
          Read-only view of your connected tools. Click Fetch to load.
        </p>
      </div>

      {/* Instantly Section */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium text-gray-900">Instantly</h2>
          <button
            onClick={() => fetchProvider("instantly")}
            disabled={loadingInstantly}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
          >
            {loadingInstantly ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Fetch
          </button>
        </div>

        {instantly?.error && (
          <ErrorBox message={instantly.error} />
        )}

        {instantly && !instantly.error && (
          <div className="space-y-4">
            {/* Campaigns */}
            <DataSection
              title="Campaigns"
              section={instantly.campaigns}
              analyticsMeta={(instantly as unknown as Record<string, unknown>).analyticsMeta as {
                error: string | null;
                sampleKeys: string[];
                analyticsCount: number;
                matchedCount: number;
              } | undefined}
              render={(data) => {
                const items = extractItems(data);
                if (items.length === 0) return <p className="text-xs text-gray-400">No campaigns</p>;
                return (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                        <th className="text-left py-2 font-medium">Name</th>
                        <th className="text-left py-2 font-medium">Status</th>
                        <th className="text-right py-2 font-medium">Sent</th>
                        <th className="text-right py-2 font-medium">Contacted</th>
                        <th className="text-right py-2 font-medium">Opens</th>
                        <th className="text-right py-2 font-medium">Replies</th>
                        <th className="text-right py-2 font-medium">Bounced</th>
                        <th className="text-right py-2 font-medium">Bounce %</th>
                        <th className="text-right py-2 font-medium">Reply %</th>
                        <th className="text-right py-2 font-medium">Opps</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((c: Record<string, unknown>, i: number) => {
                        const bounceRate = String(c.bounce_rate || "—");
                        const bounceHigh = bounceRate !== "—" && parseFloat(bounceRate) > 3;
                        return (
                        <tr key={i} className="border-b border-gray-50">
                          <td className="py-2 text-gray-900">{String(c.name || c.campaign_name || "—")}</td>
                          <td className="py-2">
                            <StatusBadge value={campaignStatusLabel(c.campaign_status_code ?? c.status)} />
                          </td>
                          <td className="py-2 text-right text-gray-600">{num(c.sent)}</td>
                          <td className="py-2 text-right text-gray-600">{num(c.contacted)}</td>
                          <td className="py-2 text-right text-gray-600">{num(c.opened)}</td>
                          <td className="py-2 text-right text-gray-600">{num(c.replied)}</td>
                          <td className="py-2 text-right text-gray-600">{num(c.bounced)}</td>
                          <td className={`py-2 text-right font-medium ${bounceHigh ? "text-red-600" : "text-gray-600"}`}>{bounceRate}</td>
                          <td className="py-2 text-right text-gray-600 font-medium">{String(c.reply_rate || "—")}</td>
                          <td className="py-2 text-right text-gray-600">{num(c.opportunities)}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              }}
            />

            {/* Accounts */}
            <DataSection
              title="Sending Accounts"
              section={instantly.accounts}
              render={(data) => {
                const items = extractItems(data);
                if (items.length === 0) return <p className="text-xs text-gray-400">No accounts</p>;
                return (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                        <th className="text-left py-2 font-medium">Email</th>
                        <th className="text-left py-2 font-medium">Status</th>
                        <th className="text-left py-2 font-medium">Warmup</th>
                        <th className="text-right py-2 font-medium">Daily Limit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((a: Record<string, unknown>, i: number) => (
                        <tr key={i} className="border-b border-gray-50">
                          <td className="py-2 text-gray-900">{String(a.email || "—")}</td>
                          <td className="py-2"><StatusBadge value={String(a.status || "unknown")} /></td>
                          <td className="py-2"><StatusBadge value={String(a.warmup_status || a.warmup || "off")} /></td>
                          <td className="py-2 text-right text-gray-600">{num(a.daily_limit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              }}
            />

            {/* Recent Replies */}
            <DataSection
              title="Recent Replies (last 50)"
              section={(instantly as unknown as Record<string, { data?: unknown; error?: string }>).replies}
              render={(data) => {
                const items = extractItems(data);
                if (items.length === 0) return <p className="text-xs text-gray-400">No emails</p>;
                return (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                        <th className="text-left py-2 font-medium">From</th>
                        <th className="text-left py-2 font-medium">To</th>
                        <th className="text-left py-2 font-medium">Subject</th>
                        <th className="text-left py-2 font-medium">Type</th>
                        <th className="text-right py-2 font-medium">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.slice(0, 50).map((e: Record<string, unknown>, i: number) => (
                        <tr key={i} className="border-b border-gray-50">
                          <td className="py-2 text-gray-900 truncate max-w-[150px]">{String(e.from_address || e.from || "—")}</td>
                          <td className="py-2 text-gray-600 truncate max-w-[150px]">{String(e.to_address || e.to || "—")}</td>
                          <td className="py-2 text-gray-600 truncate max-w-[200px]">{String(e.subject || "—")}</td>
                          <td className="py-2"><StatusBadge value={String(e.type || e.email_type || "sent")} /></td>
                          <td className="py-2 text-right text-gray-400 text-xs">{formatDate(e.timestamp || e.created_at || e.sent_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              }}
            />
          </div>
        )}

        {!instantly && !loadingInstantly && (
          <p className="text-xs text-gray-300">Click Fetch to load Instantly data</p>
        )}
      </div>

      {/* HubSpot Section */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium text-gray-900">HubSpot</h2>
          <button
            onClick={() => fetchProvider("hubspot")}
            disabled={loadingHubspot}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
          >
            {loadingHubspot ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Fetch
          </button>
        </div>

        {hubspot?.error && (
          <ErrorBox message={hubspot.error} />
        )}

        {hubspot && !hubspot.error && (
          <div className="space-y-4">
            {/* Contacts */}
            <DataSection
              title="Contacts"
              section={hubspot.contacts}
              render={(data) => {
                const raw = data as { results?: unknown[]; total?: number };
                const items = raw?.results || [];
                return (
                  <>
                    {raw?.total !== undefined && (
                      <p className="text-xs text-gray-500 mb-2">Total: {raw.total}</p>
                    )}
                    {items.length === 0 ? (
                      <p className="text-xs text-gray-400">No contacts</p>
                    ) : (
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                            <th className="text-left py-2 font-medium">Name</th>
                            <th className="text-left py-2 font-medium">Email</th>
                            <th className="text-left py-2 font-medium">Company</th>
                            <th className="text-left py-2 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(items as Record<string, unknown>[]).slice(0, 50).map((c, i) => {
                            const props = c.properties as Record<string, string> | undefined;
                            return (
                              <tr key={i} className="border-b border-gray-50">
                                <td className="py-2 text-gray-900">
                                  {[props?.firstname, props?.lastname].filter(Boolean).join(" ") || "—"}
                                </td>
                                <td className="py-2 text-gray-600">{props?.email || "—"}</td>
                                <td className="py-2 text-gray-600">{props?.company || "—"}</td>
                                <td className="py-2"><StatusBadge value={props?.lifecyclestage || props?.hs_lead_status || "—"} /></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </>
                );
              }}
            />

            {/* Deals */}
            <DataSection
              title="Deals"
              section={hubspot.deals}
              render={(data) => {
                const raw = data as { results?: unknown[]; total?: number };
                const items = raw?.results || [];
                return (
                  <>
                    {raw?.total !== undefined && (
                      <p className="text-xs text-gray-500 mb-2">Total: {raw.total}</p>
                    )}
                    {items.length === 0 ? (
                      <p className="text-xs text-gray-400">No deals</p>
                    ) : (
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                            <th className="text-left py-2 font-medium">Deal</th>
                            <th className="text-left py-2 font-medium">Stage</th>
                            <th className="text-right py-2 font-medium">Amount</th>
                            <th className="text-right py-2 font-medium">Close Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(items as Record<string, unknown>[]).slice(0, 50).map((d, i) => {
                            const props = d.properties as Record<string, string> | undefined;
                            return (
                              <tr key={i} className="border-b border-gray-50">
                                <td className="py-2 text-gray-900">{props?.dealname || "—"}</td>
                                <td className="py-2"><StatusBadge value={props?.dealstage || "—"} /></td>
                                <td className="py-2 text-right text-gray-600">
                                  {props?.amount ? `$${Number(props.amount).toLocaleString()}` : "—"}
                                </td>
                                <td className="py-2 text-right text-gray-400 text-xs">
                                  {props?.closedate ? new Date(props.closedate).toLocaleDateString() : "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </>
                );
              }}
            />
          </div>
        )}

        {!hubspot && !loadingHubspot && (
          <p className="text-xs text-gray-300">Click Fetch to load HubSpot data</p>
        )}
      </div>
    </div>
  );
}

// --- Components ---

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 p-3 rounded-md bg-red-50 border border-red-100 mb-4">
      <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
      <p className="text-[13px] text-red-700">{message}</p>
    </div>
  );
}

function DataSection({
  title,
  section,
  analyticsMeta,
  render,
}: {
  title: string;
  section?: { data?: unknown; error?: string };
  analyticsMeta?: {
    error: string | null;
    sampleKeys: string[];
    analyticsCount: number;
    matchedCount: number;
    rawSample?: Record<string, unknown> | null;
  };
  render: (data: unknown) => React.ReactNode;
}) {
  const [showRaw, setShowRaw] = useState(false);

  if (!section) return null;

  const firstItem = (() => {
    if (!section.data) return null;
    const items = extractItems(section.data);
    if (items.length > 0) return items[0];
    if (typeof section.data === "object" && !Array.isArray(section.data)) {
      const d = section.data as Record<string, unknown>;
      if (d.results && Array.isArray(d.results) && d.results.length > 0) {
        return d.results[0] as Record<string, unknown>;
      }
    }
    return null;
  })();

  const hasRawData = firstItem || (analyticsMeta && analyticsMeta.sampleKeys.length > 0);

  return (
    <div className="border border-gray-100 rounded-md p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-[13px] font-medium text-gray-700">{title}</h3>
        {hasRawData && (
          <button
            onClick={() => setShowRaw(!showRaw)}
            className="text-[10px] text-gray-400 hover:text-gray-600 transition-colors"
          >
            {showRaw ? "hide raw" : "raw keys"}
          </button>
        )}
      </div>
      {showRaw && (
        <div className="mb-3 space-y-1.5">
          {firstItem && (
            <div className="p-2 bg-gray-50 rounded text-[10px] font-mono text-gray-500 leading-relaxed">
              <span className="text-gray-400">item keys: </span>
              {Object.keys(firstItem).filter(k => !k.startsWith("_")).join(", ")}
            </div>
          )}
          {analyticsMeta && (
            <div className="p-2 bg-blue-50 rounded text-[10px] font-mono text-blue-600 leading-relaxed">
              {analyticsMeta.error ? (
                <span className="text-red-500">analytics error: {analyticsMeta.error}</span>
              ) : analyticsMeta.sampleKeys.length > 0 ? (
                <>
                  <div>
                    <span className="text-blue-400">analytics keys: </span>
                    {analyticsMeta.sampleKeys.join(", ")}
                    <span className="text-blue-400 ml-2">
                      ({analyticsMeta.matchedCount}/{analyticsMeta.analyticsCount} matched)
                    </span>
                  </div>
                  {analyticsMeta.rawSample && (
                    <pre className="mt-2 p-2 bg-white rounded text-[10px] text-gray-600 overflow-x-auto max-h-48">
                      {JSON.stringify(analyticsMeta.rawSample, null, 2)}
                    </pre>
                  )}
                </>
              ) : (
                <span className="text-amber-500">No analytics data returned</span>
              )}
              {analyticsMeta.analyticsCount > 0 && analyticsMeta.matchedCount === 0 && (
                <div className="mt-1 text-amber-600">
                  No analytics matched campaign IDs — stats show &ldquo;—&rdquo;
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {section.error ? (
        <ErrorBox message={section.error} />
      ) : (
        render(section.data)
      )}
    </div>
  );
}

function StatusBadge({ value }: { value: string }) {
  const colors: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700",
    completed: "bg-blue-50 text-blue-700",
    paused: "bg-amber-50 text-amber-700",
    draft: "bg-gray-100 text-gray-500",
    enabled: "bg-emerald-50 text-emerald-700",
    disabled: "bg-gray-100 text-gray-500",
    warmup: "bg-amber-50 text-amber-700",
    reply: "bg-emerald-50 text-emerald-700",
    sent: "bg-blue-50 text-blue-700",
    bounce: "bg-red-50 text-red-600",
  };
  const cls = colors[value.toLowerCase()] || "bg-gray-100 text-gray-500";
  return (
    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${cls}`}>
      {value}
    </span>
  );
}

// Instantly campaign_status codes (from api_v2.json Campaign schema):
// 0 = Draft, 1 = Active, 2 = Paused, 3 = Completed,
// -1 = Error, -2 = Error/Paused (bounces)
function campaignStatusLabel(code: unknown): string {
  const labels: Record<string, string> = {
    "0": "Draft",
    "1": "Active",
    "2": "Paused",
    "3": "Completed",
    "-1": "Error",
    "-2": "Paused (bounces)",
  };
  if (code == null) return "unknown";
  const s = String(code);
  return labels[s] || s;
}

// --- Helpers ---

function extractItems(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (Array.isArray(d.items)) return d.items;
    if (Array.isArray(d.data)) return d.data;
    if (Array.isArray(d.results)) return d.results;
  }
  return [];
}

function num(v: unknown): string {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  return isNaN(n) ? "—" : n.toLocaleString();
}

function formatDate(v: unknown): string {
  if (!v) return "—";
  try {
    return new Date(String(v)).toLocaleDateString();
  } catch {
    return "—";
  }
}
