"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  AlertCircle,
  BarChart3,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types (mirrors the /api/email/analytics response, never imports server modules)
// ---------------------------------------------------------------------------

type DateRange = "today" | "7d" | "30d";

interface DailyTrend {
  date: string | null;
  sent: number;
  bounced: number;
  replies: number;
  opportunities: number;
}

interface StepStat {
  step: string | null;
  variant: string | null;
  sent: number;
  replies: number;
  repliesAutomatic: number;
  replyRate: number;
}

interface AccountDailyRow {
  date: string | null;
  emailAccount: string | null;
  sent: number;
  bounced: number;
  replies: number;
}

interface WarmupRow {
  sent: number;
  received: number;
  landed_inbox: number;
  landed_spam: number;
  health_score: number | null;
  health_score_label: string | null;
}

interface LeadSupply {
  totalLeads: number;
  totalContacted: number;
  uncontactedLeads: number;
  daysLeftAt50PerDay: number;
}

interface AnalyticsData {
  dailyTrends: DailyTrend[];
  stepStats: StepStat[];
  accountDaily: AccountDailyRow[];
  warmup: Record<string, WarmupRow>;
  leadSupply: LeadSupply;
  errors?: Record<string, string>;
  fetchedAt: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dateRangeToParams(range: DateRange): { start_date: string; end_date: string } {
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
  return { start_date: start, end_date: end };
}

/** Collapsible section wrapper */
function Section({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-gray-100 rounded-md bg-white mb-3">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-gray-50 transition-colors"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
        )}
        <span className="text-[13px] font-medium text-gray-700">{title}</span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

/** Inline error for a single section */
function SectionError({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-2 text-[12px] text-amber-600 py-2">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      {message}
    </div>
  );
}

/** Empty state for a section */
function SectionEmpty({ message }: { message: string }) {
  return (
    <p className="text-[12px] text-gray-400 py-4 text-center">{message}</p>
  );
}

// ---------------------------------------------------------------------------
// Sub-sections
// ---------------------------------------------------------------------------

function DailyTrendTable({ rows }: { rows: DailyTrend[] }) {
  if (rows.length === 0) return <SectionEmpty message="No daily data available for this range." />;

  // Sort by date ascending
  const sorted = [...rows].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-gray-400 border-b border-gray-100">
            <th className="py-2 pr-4 font-medium">Date</th>
            <th className="py-2 pr-4 font-medium text-right">Sent</th>
            <th className="py-2 pr-4 font-medium text-right">Replies</th>
            <th className="py-2 pr-4 font-medium text-right">Bounced</th>
            <th className="py-2 font-medium text-right">Opportunities</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.date} className="border-b border-gray-50 hover:bg-gray-50">
              <td className="py-1.5 pr-4 text-gray-700">{row.date ?? "—"}</td>
              <td className="py-1.5 pr-4 text-right text-gray-900">{row.sent}</td>
              <td className="py-1.5 pr-4 text-right text-gray-900">{row.replies}</td>
              <td className={`py-1.5 pr-4 text-right ${row.bounced > 0 ? "text-red-600" : "text-gray-900"}`}>
                {row.bounced}
              </td>
              <td className="py-1.5 text-right text-gray-900">{row.opportunities}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StepBreakdownTable({ rows }: { rows: StepStat[] }) {
  if (rows.length === 0) return <SectionEmpty message="No step analytics available." />;

  // Find the best-performing step (highest reply rate among steps with > 0 sent)
  const bestRate = Math.max(...rows.filter((r) => r.sent > 0).map((r) => r.replyRate), 0);

  // Sort by step, then variant
  const sorted = [...rows].sort((a, b) => {
    const stepCmp = (a.step ?? "").localeCompare(b.step ?? "", undefined, { numeric: true });
    if (stepCmp !== 0) return stepCmp;
    return (a.variant ?? "").localeCompare(b.variant ?? "", undefined, { numeric: true });
  });

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-gray-400 border-b border-gray-100">
            <th className="py-2 pr-4 font-medium">Step</th>
            <th className="py-2 pr-4 font-medium">Variant</th>
            <th className="py-2 pr-4 font-medium text-right">Sent</th>
            <th className="py-2 pr-4 font-medium text-right">Replies</th>
            <th className="py-2 font-medium text-right">Reply rate</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const realReplies = Math.max(0, row.replies - row.repliesAutomatic);
            const isBest = row.sent > 0 && row.replyRate === bestRate && bestRate > 0;
            return (
              <tr
                key={`${row.step}-${row.variant}`}
                className={`border-b border-gray-50 ${isBest ? "bg-emerald-50" : "hover:bg-gray-50"}`}
              >
                <td className="py-1.5 pr-4 text-gray-700">
                  Step {row.step ?? "?"}
                </td>
                <td className="py-1.5 pr-4 text-gray-500">
                  {row.variant != null ? `Variant ${row.variant}` : "—"}
                </td>
                <td className="py-1.5 pr-4 text-right text-gray-900">{row.sent}</td>
                <td className="py-1.5 pr-4 text-right text-gray-900">{realReplies}</td>
                <td className={`py-1.5 text-right font-medium ${isBest ? "text-emerald-700" : "text-gray-900"}`}>
                  {row.replyRate.toFixed(1)}%
                  {isBest && <span className="ml-1 text-[10px] text-emerald-600">best</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AccountDailyTable({ rows }: { rows: AccountDailyRow[] }) {
  if (rows.length === 0) return <SectionEmpty message="No per-inbox daily data available." />;

  // Build a pivot: rows = dates, columns = inbox emails, values = sent count
  const dates = Array.from(new Set(rows.map((r) => r.date ?? "unknown"))).sort();
  const emails = Array.from(new Set(rows.map((r) => r.emailAccount ?? "unknown"))).sort();

  // Build lookup: date -> email -> sent
  const lookup = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const d = row.date ?? "unknown";
    const e = row.emailAccount ?? "unknown";
    if (!lookup.has(d)) lookup.set(d, new Map());
    lookup.get(d)!.set(e, (lookup.get(d)!.get(e) ?? 0) + row.sent);
  }

  // Check which emails have zero sends across all dates
  const emailTotals = new Map<string, number>();
  for (const email of emails) {
    let total = 0;
    for (const date of dates) {
      total += lookup.get(date)?.get(email) ?? 0;
    }
    emailTotals.set(email, total);
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-gray-400 border-b border-gray-100">
            <th className="py-2 pr-3 font-medium sticky left-0 bg-white">Date</th>
            {emails.map((email) => {
              const total = emailTotals.get(email) ?? 0;
              const isZero = total === 0;
              return (
                <th
                  key={email}
                  className={`py-2 px-2 font-medium text-right whitespace-nowrap ${isZero ? "text-red-400" : ""}`}
                  title={isZero ? "No sends — may be paused or broken" : undefined}
                >
                  {email.split("@")[0]}
                  {isZero && <span className="ml-1 text-red-400">!</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {dates.map((date) => (
            <tr key={date} className="border-b border-gray-50 hover:bg-gray-50">
              <td className="py-1.5 pr-3 text-gray-700 sticky left-0 bg-white">{date}</td>
              {emails.map((email) => {
                const val = lookup.get(date)?.get(email) ?? 0;
                const isZero = val === 0;
                return (
                  <td
                    key={email}
                    className={`py-1.5 px-2 text-right ${isZero ? "text-red-400" : "text-gray-900"}`}
                  >
                    {val}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {Array.from(emailTotals.entries()).some(([, t]) => t === 0) && (
        <p className="text-[10px] text-red-400 mt-2">
          Inboxes marked with ! had 0 sends in this range — they may be paused or broken.
        </p>
      )}
    </div>
  );
}

function WarmupTable({ data }: { data: Record<string, WarmupRow> }) {
  const entries = Object.entries(data);
  if (entries.length === 0) return <SectionEmpty message="No warmup data available." />;

  // Sort by email
  entries.sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-gray-400 border-b border-gray-100">
            <th className="py-2 pr-4 font-medium">Inbox</th>
            <th className="py-2 pr-4 font-medium text-right">Warmup sent</th>
            <th className="py-2 pr-4 font-medium text-right">Received</th>
            <th className="py-2 pr-4 font-medium text-right">Inbox</th>
            <th className="py-2 pr-4 font-medium text-right">Spam</th>
            <th className="py-2 font-medium text-right">Health</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([email, row]) => {
            const healthLow = row.health_score != null && row.health_score < 70;
            return (
              <tr key={email} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="py-1.5 pr-4 text-gray-700 truncate max-w-[200px]">{email}</td>
                <td className="py-1.5 pr-4 text-right text-gray-900">{row.sent}</td>
                <td className="py-1.5 pr-4 text-right text-gray-900">{row.received}</td>
                <td className="py-1.5 pr-4 text-right text-gray-900">{row.landed_inbox}</td>
                <td className={`py-1.5 pr-4 text-right ${row.landed_spam > 0 ? "text-red-600" : "text-gray-900"}`}>
                  {row.landed_spam}
                </td>
                <td className={`py-1.5 text-right font-medium ${healthLow ? "text-red-600" : "text-gray-900"}`}>
                  {row.health_score_label ?? (row.health_score != null ? `${row.health_score}%` : "—")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LeadSupplyCard({ data }: { data: LeadSupply }) {
  return (
    <div className="flex gap-6 py-2">
      <div>
        <p className="text-[11px] text-gray-400">Uncontacted leads</p>
        <p className="text-lg font-semibold text-gray-900">
          {data.uncontactedLeads.toLocaleString()}
        </p>
        <p className="text-[10px] text-gray-400">
          of {data.totalLeads.toLocaleString()} total ({data.totalContacted.toLocaleString()} contacted)
        </p>
      </div>
      <div>
        <p className="text-[11px] text-gray-400">Days left at 50/day</p>
        <p className={`text-lg font-semibold ${data.daysLeftAt50PerDay < 7 ? "text-amber-600" : "text-gray-900"}`}>
          {data.daysLeftAt50PerDay}
        </p>
        {data.daysLeftAt50PerDay < 7 && (
          <p className="text-[10px] text-amber-600">Running low — add more leads soon</p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function AdvancedAnalytics({ dateRange }: { dateRange: DateRange }) {
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchedRange, setFetchedRange] = useState<DateRange | null>(null);

  const fetchAnalytics = useCallback(async (range: DateRange) => {
    setLoading(true);
    setError(null);
    try {
      const { start_date, end_date } = dateRangeToParams(range);
      const res = await fetch(
        `/api/email/analytics?start_date=${start_date}&end_date=${end_date}`,
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load analytics");
        return;
      }
      setData(json);
      setFetchedRange(range);
    } catch {
      setError("Network error loading analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch when expanded and date range changes (or on first expand).
  // fetchAnalytics calls setState (setData/setLoading/setError) — this is a
  // data-fetch effect, same pattern as email/page.tsx mount fetch.
  /* eslint-disable react-hooks/set-state-in-effect -- data fetch on prop change */
  useEffect(() => {
    if (expanded && fetchedRange !== dateRange) {
      fetchAnalytics(dateRange);
    }
  }, [expanded, dateRange, fetchedRange, fetchAnalytics]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <div className="mt-6">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-4 py-3 border border-gray-100 rounded-md bg-white hover:bg-gray-50 transition-colors text-left"
      >
        {expanded ? (
          <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
        )}
        <BarChart3 className="w-4 h-4 text-gray-400 shrink-0" />
        <span className="text-[13px] font-medium text-gray-700">
          Advanced Analytics
        </span>
        {!expanded && (
          <span className="text-[11px] text-gray-400 ml-2">Click to expand</span>
        )}
      </button>

      {expanded && (
        <div className="mt-3">
          {loading && !data && (
            <div className="text-center py-10 border border-gray-100 rounded-md bg-white">
              <Loader2 className="w-5 h-5 mx-auto mb-2 text-gray-300 animate-spin" />
              <p className="text-[12px] text-gray-400">Loading analytics...</p>
            </div>
          )}

          {error && !data && (
            <div className="text-center py-10 border border-gray-100 rounded-md bg-white">
              <AlertCircle className="w-5 h-5 mx-auto mb-2 text-gray-300" />
              <p className="text-[12px] text-gray-500 mb-2">{error}</p>
              <button
                onClick={() => fetchAnalytics(dateRange)}
                className="text-[11px] text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1 rounded-md"
              >
                Retry
              </button>
            </div>
          )}

          {data && (
            <>
              {loading && (
                <div className="flex items-center gap-2 mb-3 text-[11px] text-gray-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Refreshing...
                </div>
              )}

              {/* Per-section errors from partial failures */}
              {data.errors && Object.keys(data.errors).length > 0 && (
                <div className="p-2 mb-3 rounded-md bg-amber-50 border border-amber-100">
                  {Object.entries(data.errors).map(([key, msg]) => (
                    <p key={key} className="text-[11px] text-amber-700">
                      {key}: {msg}
                    </p>
                  ))}
                </div>
              )}

              <Section title="Daily Trend" defaultOpen>
                {data.errors?.dailyTrends ? (
                  <SectionError message={data.errors.dailyTrends} />
                ) : (
                  <DailyTrendTable rows={data.dailyTrends} />
                )}
              </Section>

              <Section title="Per-Step Breakdown" defaultOpen>
                {data.errors?.stepStats ? (
                  <SectionError message={data.errors.stepStats} />
                ) : (
                  <StepBreakdownTable rows={data.stepStats} />
                )}
              </Section>

              <Section title="Per-Inbox Per-Day">
                {data.errors?.accountDaily ? (
                  <SectionError message={data.errors.accountDaily} />
                ) : (
                  <AccountDailyTable rows={data.accountDaily} />
                )}
              </Section>

              <Section title="Warmup Status">
                {data.errors?.warmup ? (
                  <SectionError message={data.errors.warmup} />
                ) : (
                  <WarmupTable data={data.warmup} />
                )}
              </Section>

              <Section title="Lead Supply">
                {data.errors?.campaignAnalytics ? (
                  <SectionError message={data.errors.campaignAnalytics} />
                ) : (
                  <LeadSupplyCard data={data.leadSupply} />
                )}
              </Section>

              <Section title="Reply Breakdown">
                <p className="text-[12px] text-gray-400 py-4 text-center">
                  Reply tagging coming soon — requires the inbox feature from PR #3
                  to categorize replies by scenario (interested, not now, wrong person, etc.).
                </p>
              </Section>

              <p className="text-[10px] text-gray-300 mt-2 text-right">
                Fetched{" "}
                {new Date(data.fetchedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
