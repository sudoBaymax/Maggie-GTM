"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSession } from "next-auth/react";
import {
  Mail,
  Users2,
  BarChart3,
  RefreshCw,
  Loader2,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";

// ---------------------------------------------------------------------------
// Types (mirrors the API response — never imports server modules)
// ---------------------------------------------------------------------------

interface EmailCampaign {
  id: string;
  name: string;
  isWarmup: boolean;
  sent: number;
  contacted: number;
  bounced: number;
  replies: number;
  opportunities: number;
}

interface EmailTotals {
  sent: number;
  contacted: number;
  bounced: number;
  bounceRate: number;
  replies: number;
  replyRate: number;
  positiveReplies: number;
  positiveReplyRate: number;
  inboxCount: number;
  inboxesHealthy: number;
}

interface EmailData {
  campaigns: EmailCampaign[];
  totals: EmailTotals;
  errors?: Record<string, string>;
}

interface CrmData {
  stageCounts: Array<{ label: string; count: number }>;
  totalDeals: number;
  pipelineValue: number;
  meetingsThisWeek: number;
}

interface LinkedInData {
  connectsSent: number;
  connectsAccepted: number;
  messagesSent: number;
  replies: number;
  positiveReplies: number;
  meetingsBooked: number;
  acceptanceRate: number;
  replyRate: number;
}

interface HomeResponse {
  email: EmailData | null;
  crm: CrmData | null;
  linkedin: LinkedInData | null;
  errors?: Record<string, string>;
  fetchedAt: string;
}

// ---------------------------------------------------------------------------
// Local storage key for campaign selector persistence
// ---------------------------------------------------------------------------

const CAMPAIGN_STORAGE_KEY = "maggie-home-campaigns";

function loadSavedSelections(): Set<string> {
  try {
    const stored = localStorage.getItem(CAMPAIGN_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return new Set(parsed as string[]);
    }
  } catch {
    // Ignore parse errors
  }
  return new Set();
}

function saveSelections(ids: Set<string>) {
  try {
    localStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore quota errors
  }
}

// ---------------------------------------------------------------------------
// Time ago helper
// ---------------------------------------------------------------------------

function timeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  if (diff < 0) return "just now";
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

// ---------------------------------------------------------------------------
// Format helpers
// ---------------------------------------------------------------------------

function pct(value: number): string {
  return value.toFixed(1) + "%";
}

function currency(value: number): string {
  if (value >= 1_000_000) return "$" + (value / 1_000_000).toFixed(1) + "M";
  if (value >= 1_000) return "$" + (value / 1_000).toFixed(1) + "K";
  return "$" + value.toLocaleString();
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function HomePage() {
  const { data: session } = useSession();
  const [data, setData] = useState<HomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Campaign selector state: initialized lazily from localStorage + API data
  const [selectedCampaigns, setSelectedCampaigns] = useState<Set<string>>(new Set());
  const selectorInitRef = useRef(false);
  const [selectorOpen, setSelectorOpen] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/home");
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: "Network error" }));
        setFetchError((body as { error?: string }).error ?? `Error ${res.status}`);
        setLoading(false);
        return;
      }
      const json = (await res.json()) as HomeResponse;
      setData(json);

      // Initialize campaign selector on first successful fetch
      if (!selectorInitRef.current && json.email?.campaigns) {
        selectorInitRef.current = true;
        const campaigns = json.email.campaigns;
        const saved = loadSavedSelections();

        if (saved.size > 0) {
          const valid = new Set(
            [...saved].filter((id) => campaigns.some((c) => c.id === id)),
          );
          setSelectedCampaigns(
            valid.size > 0
              ? valid
              : new Set(campaigns.filter((c) => !c.isWarmup).map((c) => c.id)),
          );
        } else {
          // Default: real campaigns checked, warmup unchecked
          setSelectedCampaigns(
            new Set(campaigns.filter((c) => !c.isWarmup).map((c) => c.id)),
          );
        }
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    void fetchData();
  }, [fetchData]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Filtered email stats (recalculated client-side from campaign data)
  const filteredEmail = useMemo(() => {
    if (!data?.email?.campaigns) return null;

    const selected = data.email.campaigns.filter((c) => selectedCampaigns.has(c.id));

    let sent = 0;
    let contacted = 0;
    let bounced = 0;
    let replies = 0;
    let opportunities = 0;

    for (const c of selected) {
      sent += c.sent;
      contacted += c.contacted;
      bounced += c.bounced;
      replies += c.replies;
      opportunities += c.opportunities;
    }

    return {
      sent,
      contacted,
      bounced,
      bounceRate: contacted > 0 ? (bounced / contacted) * 100 : 0,
      replies,
      replyRate: contacted > 0 ? (replies / contacted) * 100 : 0,
      positiveReplies: opportunities,
      inboxCount: data.email.totals.inboxCount,
      inboxesHealthy: data.email.totals.inboxesHealthy,
    };
  }, [data, selectedCampaigns]);

  // Toggle a single campaign
  function toggleCampaign(id: string) {
    setSelectedCampaigns((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveSelections(next);
      return next;
    });
  }

  // Select/deselect all
  function selectAll(checked: boolean) {
    if (!data?.email?.campaigns) return;
    const next = checked
      ? new Set(data.email.campaigns.map((c) => c.id))
      : new Set<string>();
    setSelectedCampaigns(next);
    saveSelections(next);
  }

  // Build status paragraph
  const statusText = useMemo(() => {
    const parts: string[] = [];

    if (filteredEmail) {
      const e = filteredEmail;
      let emailPart = `Email: ${e.sent.toLocaleString()} sent`;
      if (e.positiveReplies > 0) emailPart += `, ${e.positiveReplies} positive repl${e.positiveReplies === 1 ? "y" : "ies"}`;
      if (e.replies > 0) emailPart += `, ${pct(e.replyRate)} reply rate`;
      if (e.bounceRate > 2.5) emailPart += `, bounce rate ${pct(e.bounceRate)} (high)`;
      if (e.inboxCount > 0) {
        const unhealthy = e.inboxCount - e.inboxesHealthy;
        if (unhealthy > 0) emailPart += `, ${unhealthy} inbox${unhealthy === 1 ? "" : "es"} with errors`;
      }
      parts.push(emailPart);
    }

    if (data?.linkedin) {
      const l = data.linkedin;
      let liPart = `LinkedIn: ${l.connectsSent} connects`;
      if (l.connectsSent > 0) liPart += `, ${pct(l.acceptanceRate)} acceptance`;
      if (l.meetingsBooked > 0) liPart += `, ${l.meetingsBooked} meeting${l.meetingsBooked === 1 ? "" : "s"} booked`;
      parts.push(liPart);
    }

    if (data?.crm) {
      const c = data.crm;
      let crmPart = `CRM: ${c.totalDeals} deal${c.totalDeals === 1 ? "" : "s"}`;
      if (c.meetingsThisWeek > 0) crmPart += `, ${c.meetingsThisWeek} meeting${c.meetingsThisWeek === 1 ? "" : "s"} this week`;
      if (c.pipelineValue > 0) crmPart += `, ${currency(c.pipelineValue)} pipeline`;
      parts.push(crmPart);
    }

    return parts.length > 0 ? parts.join(". ") + "." : "";
  }, [filteredEmail, data]);

  const firstName = session?.user?.name?.split(" ")[0] || "there";

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-medium text-black">
            Welcome back, {firstName}
          </h1>
          {data?.fetchedAt && (
            <p className="text-xs text-gray-400 mt-0.5">
              Updated {timeAgo(data.fetchedAt)}
            </p>
          )}
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          Refresh
        </button>
      </div>

      {/* Top-level errors */}
      {fetchError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-md flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-red-500 mt-0.5 shrink-0" />
          <p className="text-xs text-red-700">{fetchError}</p>
        </div>
      )}

      {data?.errors && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-100 rounded-md space-y-1">
          {Object.entries(data.errors).map(([source, msg]) => (
            <div key={source} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-700">
                <span className="font-medium capitalize">{source}:</span> {msg}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Campaign selector (collapsible) */}
      {data?.email?.campaigns && data.email.campaigns.length > 0 && (
        <div className="mb-4 border border-gray-200 rounded-md bg-white">
          <button
            onClick={() => setSelectorOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-gray-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              {selectorOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
              )}
              <span className="text-[13px] font-medium text-gray-700">
                Campaigns
              </span>
              <span className="text-[11px] text-gray-400">
                {selectedCampaigns.size} of {data.email.campaigns.length} selected
              </span>
            </div>
          </button>

          {selectorOpen && (
            <div className="px-3 pb-3 border-t border-gray-100 pt-2">
              <div className="flex items-center gap-3 mb-2">
                <button
                  onClick={() => selectAll(true)}
                  className="text-[11px] text-blue-600 hover:underline"
                >
                  Select all
                </button>
                <button
                  onClick={() => selectAll(false)}
                  className="text-[11px] text-blue-600 hover:underline"
                >
                  Deselect all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 max-h-48 overflow-y-auto">
                {data.email.campaigns.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 px-2 py-1 rounded hover:bg-gray-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCampaigns.has(c.id)}
                      onChange={() => toggleCampaign(c.id)}
                      className="w-3.5 h-3.5 rounded border-gray-300 text-black focus:ring-black"
                    />
                    <span className="text-[12px] text-gray-700 truncate">
                      {c.name}
                    </span>
                    {c.isWarmup && (
                      <span className="text-[9px] px-1.5 py-0.5 bg-orange-100 text-orange-600 rounded-full shrink-0">
                        warmup
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Three cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-5">
        {/* Email Card */}
        <ChannelCard
          icon={Mail}
          title="Email"
          href="/email"
          loading={loading && !data}
          error={data?.errors?.email}
          empty={!data?.email}
          emptyMessage="Instantly is not connected"
        >
          {filteredEmail && (
            <div className="space-y-2">
              <StatRow label="Sent" value={filteredEmail.sent.toLocaleString()} href="/email" />
              <StatRow
                label="Reply rate (7d)"
                value={pct(filteredEmail.replyRate)}
                href="/email"
              />
              <StatRow
                label="Positive replies"
                value={String(filteredEmail.positiveReplies)}
                href="/email"
              />
              <StatRow
                label="Bounce rate"
                value={pct(filteredEmail.bounceRate)}
                alert={filteredEmail.bounceRate > 2.5}
                href="/email"
              />
              <StatRow
                label="Inboxes"
                value={`${filteredEmail.inboxesHealthy} / ${filteredEmail.inboxCount} healthy`}
                href="/email"
              />
            </div>
          )}
        </ChannelCard>

        {/* LinkedIn Card */}
        <ChannelCard
          icon={Users2}
          title="LinkedIn"
          href="/linkedin"
          loading={loading && !data}
          error={data?.errors?.linkedin}
          empty={!data?.linkedin || (data.linkedin.connectsSent === 0 && data.linkedin.messagesSent === 0)}
          emptyMessage="No LinkedIn data yet"
        >
          {data?.linkedin && (
            <div className="space-y-2">
              <StatRow
                label="Connects sent (7d)"
                value={String(data.linkedin.connectsSent)}
                href="/linkedin"
              />
              <StatRow
                label="Acceptance rate"
                value={pct(data.linkedin.acceptanceRate)}
                href="/linkedin"
              />
              <StatRow
                label="Reply rate"
                value={pct(data.linkedin.replyRate)}
                href="/linkedin"
              />
              <StatRow
                label="Meetings booked"
                value={String(data.linkedin.meetingsBooked)}
                href="/linkedin"
              />
            </div>
          )}
        </ChannelCard>

        {/* CRM Card */}
        <ChannelCard
          icon={BarChart3}
          title="CRM"
          href="/crm"
          loading={loading && !data}
          error={data?.errors?.crm}
          empty={!data?.crm}
          emptyMessage="HubSpot is not connected"
        >
          {data?.crm && (
            <div className="space-y-2">
              {data.crm.stageCounts.map((s) => (
                <StatRow
                  key={s.label}
                  label={s.label}
                  value={String(s.count)}
                  href="/crm"
                />
              ))}
              <div className="border-t border-gray-100 pt-2 mt-2">
                <StatRow
                  label="Meetings this week"
                  value={String(data.crm.meetingsThisWeek)}
                  href="/crm"
                />
                <StatRow
                  label="Pipeline value"
                  value={currency(data.crm.pipelineValue)}
                  href="/crm"
                />
              </div>
            </div>
          )}
        </ChannelCard>
      </div>

      {/* Status paragraph */}
      {statusText && (
        <div className="p-3 bg-gray-50 border border-gray-200 rounded-md">
          <p className="text-[13px] text-gray-700 leading-relaxed">{statusText}</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Channel card wrapper
// ---------------------------------------------------------------------------

function ChannelCard({
  icon: Icon,
  title,
  href,
  loading,
  error,
  empty,
  emptyMessage,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  href: string;
  loading: boolean;
  error?: string;
  empty: boolean;
  emptyMessage: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-gray-200 rounded-md bg-white p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-gray-400" />
          <h2 className="text-sm font-medium text-gray-900">{title}</h2>
        </div>
        <Link
          href={href}
          className="text-[11px] text-blue-600 hover:underline"
        >
          View
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="w-4 h-4 animate-spin text-gray-300" />
        </div>
      ) : error ? (
        <div className="flex items-start gap-2 py-3">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-700">{error}</p>
        </div>
      ) : empty ? (
        <p className="text-xs text-gray-400 py-6 text-center">{emptyMessage}</p>
      ) : (
        children
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stat row (a single metric line inside a card)
// ---------------------------------------------------------------------------

function StatRow({
  label,
  value,
  href,
  alert,
}: {
  label: string;
  value: string;
  href?: string;
  alert?: boolean;
}) {
  const content = (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-[12px] text-gray-500">{label}</span>
      <span
        className={`text-[13px] font-medium ${
          alert ? "text-red-600" : "text-gray-900"
        }`}
      >
        {value}
      </span>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block hover:bg-gray-50 rounded px-1 -mx-1 transition-colors">
        {content}
      </Link>
    );
  }
  return content;
}
