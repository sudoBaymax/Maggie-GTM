"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import {
  Mail,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Loader2,
  Inbox,
  Globe,
  X,
} from "lucide-react";
import WeeklyNotepad from "@/components/email/WeeklyNotepad";
import InboxPanel from "@/components/email/InboxPanel";

// ---------------------------------------------------------------------------
// Types (mirrors the API responses, never imports server modules)
// ---------------------------------------------------------------------------

interface CampaignRow {
  id: string;
  name: string;
  status: unknown;
  isWarmup: boolean;
  sent: number;
  contacted: number;
  bounced: number;
  replies: number;
  opportunities: number;
}

interface Totals {
  sent: number;
  contacted: number;
  bounced: number;
  bounceRate: number;
  replies: number;
  replyRate: number;
  positiveReplies: number;
  positiveReplyRate: number;
  inboxCount: number;
  domainCount: number;
  inboxesHealthy: number;
  hasDailyData: boolean;
}

interface AccountRow {
  email: string;
  status: number | null;
  warmupActive: boolean;
  warmupStatus: number | null;
  dailyLimit: number | null;
}

interface EmailData {
  campaigns: CampaignRow[];
  totals: Totals;
  accounts: AccountRow[];
  errors?: Record<string, string>;
  fetchedAt: string;
}

interface CampaignSummary {
  campaignId: string;
  campaignName: string;
  status: string | null;
  statusMessage: string | null;
  aiSummary: string | null;
  error?: string | null;
}

interface SummaryData {
  summaries: CampaignSummary[];
  fetchedAt: string;
}

// ---------------------------------------------------------------------------
// Domain / inbox grouping (spec 4.3)
// ---------------------------------------------------------------------------

interface DomainGroup {
  domain: string;
  inboxes: AccountRow[];
  sent: number;    // placeholder — per-inbox send data requires account analytics (PR #8)
  bounced: number; // placeholder
}

function groupByDomain(accounts: AccountRow[]): DomainGroup[] {
  const map = new Map<string, AccountRow[]>();
  for (const a of accounts) {
    const domain = a.email?.split("@")[1] ?? "unknown";
    const list = map.get(domain) ?? [];
    list.push(a);
    map.set(domain, list);
  }
  return Array.from(map.entries())
    .map(([domain, inboxes]) => ({
      domain,
      inboxes,
      // Per-inbox sent/bounced requires /api/v2/accounts/analytics/daily (PR #8).
      // Showing 0 with a note is better than fake numbers (CLAUDE.md section 8).
      sent: 0,
      bounced: 0,
    }))
    .sort((a, b) => b.inboxes.length - a.inboxes.length);
}

// ---------------------------------------------------------------------------
// Stat card
// ---------------------------------------------------------------------------

function StatCard({
  label,
  value,
  detail,
  alert,
  onClick,
}: {
  label: string;
  value: string | number;
  detail?: string;
  alert?: boolean;
  onClick?: () => void;
}) {
  const Wrapper = onClick ? "button" : "div";
  return (
    <Wrapper
      onClick={onClick}
      className={`p-3 rounded-md border text-left transition-colors ${
        alert
          ? "border-red-200 bg-red-50"
          : "border-gray-200 bg-white"
      } ${onClick ? "hover:border-gray-300 cursor-pointer" : ""}`}
    >
      <p className="text-[11px] text-gray-400 mb-0.5">{label}</p>
      <p className={`text-lg font-semibold ${alert ? "text-red-700" : "text-gray-900"}`}>
        {value}
      </p>
      {detail && <p className="text-[10px] text-gray-400 mt-0.5">{detail}</p>}
    </Wrapper>
  );
}

// ---------------------------------------------------------------------------
// Date filter
// ---------------------------------------------------------------------------

type DateRange = "today" | "7d" | "30d";

function DateFilter({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (v: DateRange) => void;
}) {
  const opts: { key: DateRange; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "7d", label: "7 days" },
    { key: "30d", label: "30 days" },
  ];
  return (
    <div className="flex gap-1">
      {opts.map((o) => (
        <button
          key={o.key}
          onClick={() => onChange(o.key)}
          className={`px-2.5 py-1 text-[11px] rounded-md transition-colors ${
            value === o.key
              ? "bg-gray-900 text-white"
              : "bg-gray-100 text-gray-500 hover:bg-gray-200"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Domains / Inboxes panel (spec 4.3)
// ---------------------------------------------------------------------------

function DomainsPanel({
  domains,
  onClose,
}: {
  domains: DomainGroup[];
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus the panel on mount and add a document-level Escape listener
  useEffect(() => {
    panelRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function toggle(domain: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });
  }

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/40"
      onClick={(e) => {
        // Close only when clicking the backdrop itself, not the panel content
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="bg-white rounded-md border border-gray-200 w-full max-w-2xl max-h-[70vh] flex flex-col outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <div>
            <h2 className="text-sm font-medium text-gray-900">
              Domains &amp; Inboxes
            </h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {domains.length} domain{domains.length !== 1 ? "s" : ""},{" "}
              {domains.reduce((s, d) => s + d.inboxes.length, 0)} inbox
              {domains.reduce((s, d) => s + d.inboxes.length, 0) !== 1
                ? "es"
                : ""}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 space-y-1">
          {domains.length === 0 && (
            <p className="text-[13px] text-gray-400 text-center py-8">
              No inboxes found
            </p>
          )}
          {domains.map((d) => (
            <div key={d.domain} className="border border-gray-100 rounded-md">
              <button
                onClick={() => toggle(d.domain)}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-gray-50 transition-colors"
              >
                {expanded.has(d.domain) ? (
                  <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                )}
                <Globe className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <span className="text-[13px] font-medium text-gray-900 flex-1">
                  {d.domain}
                </span>
                <span className="text-[11px] text-gray-400">
                  {d.inboxes.length} inbox{d.inboxes.length !== 1 ? "es" : ""}
                </span>
              </button>

              {expanded.has(d.domain) && (
                <div className="border-t border-gray-50">
                  {d.inboxes.map((inbox) => {
                    // status: 1=active, 2=paused, 3=error, negative=failures
                    const hasError = inbox.status !== null && inbox.status !== 1;
                    const statusLabel = inbox.status === 1 ? "Active"
                      : inbox.status === 2 ? "Paused"
                      : inbox.status === 3 ? "Error"
                      : inbox.status !== null ? `Status ${inbox.status}`
                      : "Unknown";
                    return (
                      <div
                        key={inbox.email}
                        className={`flex items-center gap-3 px-3 py-2 pl-10 text-[12px] ${
                          hasError ? "bg-red-50" : "hover:bg-gray-50"
                        }`}
                      >
                        <Inbox className="w-3.5 h-3.5 text-gray-300 shrink-0" />
                        <span className="flex-1 text-gray-700 truncate">
                          {inbox.email}
                        </span>
                        <span className="text-gray-400 shrink-0">
                          Limit: {inbox.dailyLimit ?? "?"}
                        </span>
                        <span
                          className={`shrink-0 ${
                            inbox.warmupActive ? "text-emerald-600" : "text-gray-300"
                          }`}
                        >
                          {inbox.warmupActive ? "Warmup ON" : "Warmup OFF"}
                        </span>
                        {hasError && (
                          <span className="text-red-600 font-medium shrink-0">
                            {statusLabel}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-gray-100 text-[10px] text-gray-300">
          Per-inbox sent/bounce data requires account analytics (coming in PR #8)
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

function dateRangeToParams(range: DateRange): string {
  const now = new Date();
  const end = now.toISOString().split("T")[0];
  let start: string;
  if (range === "today") {
    start = end;
  } else if (range === "7d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    start = d.toISOString().split("T")[0];
  } else {
    const d = new Date(now);
    d.setDate(d.getDate() - 30);
    start = d.toISOString().split("T")[0];
  }
  return `start_date=${start}&end_date=${end}`;
}

export default function EmailPage() {
  const { data: sessionData } = useSession();
  const userEmail = sessionData?.user?.email ?? "";
  const [data, setData] = useState<EmailData | null>(null);
  const [summaryData, setSummaryData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRange>("7d");
  const [showPanel, setShowPanel] = useState(false);
  // Campaign selector: IDs that are checked. null = not initialized yet (use defaults).
  const [selectedCampaigns, setSelectedCampaigns] = useState<Set<string> | null>(null);

  // ---- Fetch main data ----
  const fetchData = useCallback(async (range: DateRange) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/email?${dateRangeToParams(range)}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load email data");
        return;
      }
      setData(json);
      // On first load, default: check non-warmup campaigns
      if (!selectedCampaigns) {
        const defaults = new Set(
          (json.campaigns as CampaignRow[])
            .filter((c) => !c.isWarmup)
            .map((c) => c.id),
        );
        setSelectedCampaigns(defaults);
      }
    } catch {
      setError("Network error loading email data");
    } finally {
      setLoading(false);
    }
  }, [selectedCampaigns]);

  // ---- Fetch AI summaries (may be slower) ----
  const fetchSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch("/api/email/summary");
      const json = await res.json();
      if (!res.ok) {
        setSummaryError(json.error ?? "Failed to load AI summary");
        return;
      }
      setSummaryData(json);
    } catch {
      setSummaryError("Network error loading AI summary");
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  // Fetch both in parallel on mount
  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    fetchData(dateRange);
    fetchSummary();
  }, []); // intentionally empty — refetch is triggered by handleDateChange
  /* eslint-enable react-hooks/set-state-in-effect */

  function handleDateChange(range: DateRange) {
    setDateRange(range);
    fetchData(range);
  }

  // Recompute totals based on selected campaigns
  function computeSelectedTotals(): Totals | null {
    if (!data || !selectedCampaigns) return data?.totals ?? null;
    const selected = data.campaigns.filter((c) => selectedCampaigns.has(c.id));
    const sent = selected.reduce((s, c) => s + c.sent, 0);
    const contacted = selected.reduce((s, c) => s + c.contacted, 0);
    const bounced = selected.reduce((s, c) => s + c.bounced, 0);
    const replies = selected.reduce((s, c) => s + c.replies, 0);
    const opportunities = selected.reduce((s, c) => s + c.opportunities, 0);
    return {
      ...data.totals,
      sent,
      contacted,
      bounced,
      bounceRate: contacted > 0 ? (bounced / contacted) * 100 : 0,
      replies,
      replyRate: contacted > 0 ? (replies / contacted) * 100 : 0,
      positiveReplies: opportunities,
      positiveReplyRate: contacted > 0 ? (opportunities / contacted) * 100 : 0,
    };
  }

  function toggleCampaign(id: string) {
    setSelectedCampaigns((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    if (!data) return;
    setSelectedCampaigns(new Set(data.campaigns.map((c) => c.id)));
  }

  function selectNone() {
    setSelectedCampaigns(new Set());
  }

  // ---- Not connected state ----
  if (!loading && error) {
    return (
      <div className="max-w-6xl mx-auto">
        <h1 className="text-lg font-medium text-gray-900 mb-1">Email</h1>
        <p className="text-xs text-gray-400 mb-6">
          Instantly status, inboxes, replies, analytics
        </p>
        <div className="text-center py-16 border border-gray-100 rounded-md bg-white">
          <AlertCircle className="w-6 h-6 mx-auto mb-3 text-gray-300" />
          <p className="text-[13px] text-gray-500 mb-3">{error}</p>
          <button
            onClick={() => {
              fetchData(dateRange);
              fetchSummary();
            }}
            className="text-[12px] text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      </div>
    );
  }

  // ---- Loading state ----
  if (loading || !data) {
    return (
      <div className="max-w-6xl mx-auto">
        <h1 className="text-lg font-medium text-gray-900 mb-1">Email</h1>
        <p className="text-xs text-gray-400 mb-6">
          Instantly status, inboxes, replies, analytics
        </p>
        <div className="text-center py-20">
          <Loader2 className="w-5 h-5 mx-auto mb-3 text-gray-300 animate-spin" />
          <p className="text-[13px] text-gray-400">Loading Instantly data...</p>
        </div>
      </div>
    );
  }

  const { accounts } = data;
  const totals = computeSelectedTotals() ?? data.totals;
  const domains = groupByDomain(accounts);
  const bounceAlert = totals.bounceRate > 2.5;

  // Find the primary summary (first non-null ai_summary)
  const activeSummaries = (summaryData?.summaries ?? []).filter(
    (s) => s.aiSummary || s.statusMessage,
  );

  return (
    <div className="max-w-6xl mx-auto">
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-medium text-gray-900">Email</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Instantly status, inboxes, analytics
            {data.fetchedAt && (
              <span className="ml-2">
                Updated{" "}
                {new Date(data.fetchedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <a
            href="https://app.instantly.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12px] text-gray-500 hover:text-gray-900 inline-flex items-center gap-1"
          >
            Open in Instantly <ExternalLink className="w-3 h-3" />
          </a>
          <button
            onClick={() => {
              fetchData(dateRange);
              fetchSummary();
            }}
            className="p-1.5 text-gray-400 hover:text-gray-600 rounded-md hover:bg-gray-100"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ---- 4.1 Instantly AI summary bar ---- */}
      <div className="mb-6">
        {summaryLoading ? (
          <div className="p-3 border border-gray-100 rounded-md bg-white flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 text-gray-300 animate-spin shrink-0" />
            <span className="text-[12px] text-gray-400">
              Loading AI summary...
            </span>
          </div>
        ) : summaryError ? (
          <div className="p-3 border border-amber-100 rounded-md bg-amber-50 text-[12px] text-amber-700">
            {summaryError}
          </div>
        ) : activeSummaries.length > 0 ? (
          <div className="space-y-2">
            {activeSummaries.map((s) => (
              <div
                key={s.campaignId}
                className="p-3 border border-gray-100 rounded-md bg-white"
              >
                <div className="flex items-center gap-2 mb-1">
                  <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="text-[11px] font-medium text-gray-500">
                    {s.campaignName}
                  </span>
                  {s.status && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        s.status === "healthy"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {s.status}
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-gray-700 leading-relaxed">
                  {s.aiSummary ?? s.statusMessage}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-3 border border-gray-100 rounded-md bg-white text-[12px] text-gray-400">
            No AI summaries available for current campaigns.
          </div>
        )}
      </div>

      {/* ---- Campaign selector ---- */}
      {data.campaigns.length > 0 && (
        <div className="mb-4 p-3 border border-gray-100 rounded-md bg-white">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-medium text-gray-500 uppercase tracking-wide">
              Campaigns
            </h3>
            <div className="flex gap-2">
              <button
                onClick={selectAll}
                className="text-[10px] text-gray-400 hover:text-gray-600"
              >
                All
              </button>
              <button
                onClick={selectNone}
                className="text-[10px] text-gray-400 hover:text-gray-600"
              >
                None
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.campaigns.map((c) => {
              const checked = selectedCampaigns?.has(c.id) ?? !c.isWarmup;
              return (
                <label
                  key={c.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] cursor-pointer border transition-colors ${
                    checked
                      ? "bg-gray-900 text-white border-gray-900"
                      : "bg-white text-gray-500 border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCampaign(c.id)}
                    className="sr-only"
                  />
                  {c.name}
                  {c.isWarmup && (
                    <span className="text-[9px] opacity-60">(warmup)</span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* ---- 4.2 Headline numbers ---- */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[13px] font-medium text-gray-700">
          Headline numbers
        </h2>
        <DateFilter value={dateRange} onChange={handleDateChange} />
      </div>

      {!totals.hasDailyData && dateRange !== "7d" && (
        <p className="text-[10px] text-amber-600 mb-2">
          Daily analytics unavailable for this range. Showing all-time totals.
        </p>
      )}

      {data.errors && Object.keys(data.errors).length > 0 && (
        <div className="p-2 mb-3 rounded-md bg-amber-50 border border-amber-100">
          {Object.entries(data.errors).map(([key, msg]) => (
            <p key={key} className="text-[11px] text-amber-700">
              {key}: {msg}
            </p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-6">
        <StatCard
          label="Bounce rate"
          value={`${totals.bounceRate.toFixed(1)}%`}
          detail={`${totals.bounced} bounced / ${totals.contacted} contacted`}
          alert={bounceAlert}
        />
        <StatCard
          label="Reply rate"
          value={`${totals.replyRate.toFixed(1)}%`}
          detail={`${totals.replies} unique replies`}
        />
        <StatCard
          label="Positive reply rate"
          value={`${totals.positiveReplyRate.toFixed(1)}%`}
          detail={`${totals.positiveReplies} opportunities`}
        />
        <StatCard
          label="Sent vs contacted"
          value={totals.sent.toLocaleString()}
          detail={`${totals.contacted.toLocaleString()} contacted`}
        />
        <StatCard
          label="Inboxes healthy"
          value={`${totals.inboxesHealthy} / ${totals.inboxCount}`}
          alert={totals.inboxesHealthy < totals.inboxCount}
        />
        <StatCard
          label="# Inboxes"
          value={totals.inboxCount}
          onClick={() => setShowPanel(true)}
        />
        <StatCard
          label="# Domains"
          value={totals.domainCount}
          onClick={() => setShowPanel(true)}
        />
      </div>

      {/* ---- 4.3 Domains / inboxes panel ---- */}
      {showPanel && (
        <DomainsPanel domains={domains} onClose={() => setShowPanel(false)} />
      )}

      {/* ---- 4.4 Replies to answer ---- */}
      <InboxPanel userEmail={userEmail} />

      {/* Weekly notepad */}
      <WeeklyNotepad />

      {/* Placeholder for advanced analytics */}
      <div className="text-center py-10 border border-gray-100 rounded-md bg-white">
        <Mail className="w-6 h-6 mx-auto mb-2 text-gray-200" />
        <p className="text-[12px] text-gray-400">
          Advanced analytics coming in PR #8
        </p>
      </div>
    </div>
  );
}
