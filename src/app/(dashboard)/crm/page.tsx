"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Kanban,
  Loader2,
  RefreshCw,
  AlertTriangle,
  ExternalLink,
  Clock,
  Calendar,
} from "lucide-react";

// ---- Types matching the API response ----

interface DealCard {
  id: string;
  dealname: string | null;
  amount: string | null;
  dealstage: string | null;
  pipeline: string | null;
  closedate: string | null;
  createdate: string | null;
  hs_lastmodifieddate: string | null;
  contactName: string | null;
  contactCompany: string | null;
  nextMeetingAt: string | null;
  hubspotUrl: string;
}

interface StageGroup {
  id: string;
  label: string;
  displayOrder: number;
  deals: DealCard[];
}

interface CrmResponse {
  stages: StageGroup[];
  totalDeals: number;
  portalId: number;
  fetchedAt: string;
}

// The spec-defined column order for the Magni Sales Pipeline.
// Stages are matched by label (case-insensitive).
// Any stage not in this list is appended at the end.
const STAGE_ORDER: string[] = [
  "Warm Prospect",
  "Meeting Booked",
  "Meeting Shown - Qualified",
  "Meeting Shown - Disqualified",
  "No Show",
  "Second Call - Closing Call",
  "Pilot",
  "Contract",
  "Closed Won",
  "Closed Lost",
];

/** Map a stage label to its ordered position, or Infinity if unknown. */
function stageOrderIndex(label: string): number {
  const idx = STAGE_ORDER.findIndex(
    (s) => s.toLowerCase() === label.toLowerCase()
  );
  return idx >= 0 ? idx : Infinity;
}

/** Format a currency amount, e.g. "50000" -> "$50,000". */
function formatAmount(raw: string | null): string | null {
  if (!raw) return null;
  const num = parseFloat(raw);
  if (isNaN(num)) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(num);
}

/** Calculate days since a date string. */
function daysSince(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const then = new Date(dateStr);
  if (isNaN(then.getTime())) return null;
  const now = new Date();
  return Math.floor((now.getTime() - then.getTime()) / (1000 * 60 * 60 * 24));
}

/** Human-readable "X ago" from an ISO timestamp. */
function timeAgo(isoString: string): string {
  const then = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - then.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

/** Format an ISO date as a short meeting time in ET, e.g. "Dec 5, 2:30 PM ET". */
function formatMeetingET(isoString: string): string | null {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }) + " ET";
}

const REFRESH_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

export default function CrmPage() {
  const [data, setData] = useState<CrmResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [now, setNow] = useState(0); // set by tick effect; avoids prerender instability
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchDeals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/crm/deals");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(
          body.error || `Failed to load deals (HTTP ${res.status})`
        );
        return;
      }
      const json: CrmResponse = await res.json();
      setData(json);
      setFetchedAt(json.fetchedAt);
    } catch {
      setError("Network error — could not reach the server");
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial fetch
  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    void fetchDeals();
  }, [fetchDeals]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Auto-refresh every 2 minutes while the tab is visible
  useEffect(() => {
    function startPolling() {
      stopPolling();
      intervalRef.current = setInterval(() => {
        void fetchDeals();
      }, REFRESH_INTERVAL_MS);
    }

    function stopPolling() {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        // Refresh immediately when the tab becomes visible, then resume polling
        void fetchDeals();
        startPolling();
      } else {
        stopPolling();
      }
    }

    startPolling();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchDeals]);

  // Tick the "updated Xs ago" display every 30 seconds
  /* eslint-disable react-hooks/set-state-in-effect -- timer tick */
  useEffect(() => {
    setNow(Date.now());
    tickRef.current = setInterval(() => {
      setNow(Date.now());
    }, 30_000);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Sort stages by the spec-defined order
  const orderedStages = data
    ? [...data.stages].sort(
        (a, b) => stageOrderIndex(a.label) - stageOrderIndex(b.label)
      )
    : [];

  // Collapse "Closed Won" and "Closed Lost" into a single "Contract" column
  // per spec: "Contract (Closed Won/Lost collapsed)"
  const collapsedStages = collapseClosedStages(orderedStages);

  // Suppress the timestamp reactivity lint: `now` is intentionally used to
  // force re-render of the "updated Xs ago" text.
  void now;

  return (
    <div className="max-w-full mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 px-1">
        <div>
          <h1 className="text-lg font-medium text-gray-900">CRM</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            HubSpot deal pipeline — all deals, always current
          </p>
        </div>
        <div className="flex items-center gap-3">
          {fetchedAt && (
            <span className="text-[10px] text-gray-300 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Updated {timeAgo(fetchedAt)}
            </span>
          )}
          {data && (
            <span className="text-[11px] text-gray-500 font-medium">
              {data.totalDeals} deal{data.totalDeals !== 1 ? "s" : ""}
            </span>
          )}
          <button
            onClick={() => void fetchDeals()}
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
      </div>

      {/* Error state */}
      {error && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-100 rounded-md flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-700">{error}</p>
        </div>
      )}

      {/* Loading state (initial only) */}
      {loading && !data && !error && (
        <div className="text-center py-20">
          <Loader2 className="w-6 h-6 mx-auto mb-3 text-gray-300 animate-spin" />
          <p className="text-[13px] text-gray-400">
            Loading deals from HubSpot...
          </p>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && data && data.totalDeals === 0 && (
        <div className="text-center py-20">
          <Kanban className="w-8 h-8 mx-auto mb-3 text-gray-200" />
          <p className="text-[13px] text-gray-400">
            No deals found in HubSpot
          </p>
        </div>
      )}

      {/* Board */}
      {data && data.totalDeals > 0 && (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-3 min-w-max px-1">
            {collapsedStages.map((stage) => (
              <StageColumn key={stage.id} stage={stage} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Stage column ----

function StageColumn({ stage }: { stage: StageGroup }) {
  return (
    <div className="w-64 shrink-0 flex flex-col">
      {/* Column header */}
      <div className="flex items-center justify-between px-2 py-2 mb-2">
        <h2 className="text-[12px] font-semibold text-gray-700 uppercase tracking-wide truncate">
          {stage.label}
        </h2>
        <span className="text-[10px] text-gray-400 font-medium bg-gray-100 px-1.5 py-0.5 rounded-full shrink-0 ml-1">
          {stage.deals.length}
        </span>
      </div>

      {/* Cards */}
      <div className="flex flex-col gap-2 flex-1">
        {stage.deals.length === 0 && (
          <div className="text-center py-8">
            <p className="text-[11px] text-gray-300">No deals</p>
          </div>
        )}
        {stage.deals.map((deal) => (
          <DealCardComponent key={deal.id} deal={deal} />
        ))}
      </div>
    </div>
  );
}

// ---- Deal card ----

function DealCardComponent({ deal }: { deal: DealCard }) {
  const amount = formatAmount(deal.amount);
  // hs_lastmodifieddate tracks any deal edit, not stage entry.
  // Label honestly until we fetch hs_v2_date_entered_{stageId}.
  const daysSinceActivity = daysSince(deal.hs_lastmodifieddate);
  const meetingLabel = deal.nextMeetingAt ? formatMeetingET(deal.nextMeetingAt) : null;

  return (
    <a
      href={deal.hubspotUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="block p-3 bg-white border border-gray-100 rounded-md hover:border-gray-200 hover:shadow-sm transition-all group"
    >
      {/* Company name (primary line) */}
      <div className="flex items-start justify-between gap-1">
        <p className="text-[13px] font-medium text-gray-900 leading-tight truncate">
          {deal.contactCompany || deal.dealname || "Unnamed deal"}
        </p>
        <ExternalLink className="w-3 h-3 text-gray-300 group-hover:text-gray-500 shrink-0 mt-0.5" />
      </div>

      {/* Contact name */}
      {deal.contactName && (
        <p className="text-[11px] text-gray-500 mt-0.5 truncate">
          {deal.contactName}
        </p>
      )}

      {/* Next meeting (shown only if one exists) */}
      {meetingLabel && (
        <div className="flex items-center gap-1 mt-1.5">
          <Calendar className="w-3 h-3 text-blue-500 shrink-0" />
          <span className="text-[10px] font-medium text-blue-600 truncate">
            {meetingLabel}
          </span>
        </div>
      )}

      {/* Bottom row: amount + days in stage */}
      <div className="flex items-center justify-between mt-2">
        {amount ? (
          <span className="text-[11px] font-medium text-gray-700">
            {amount}
          </span>
        ) : (
          <span />
        )}
        {daysSinceActivity !== null && (
          <span
            className={`text-[10px] ${
              daysSinceActivity > 14
                ? "text-amber-500"
                : "text-gray-400"
            }`}
          >
            {daysSinceActivity}d since activity
          </span>
        )}
      </div>
    </a>
  );
}

// ---- Helper: collapse Closed Won/Lost into Contract ----

function collapseClosedStages(stages: StageGroup[]): StageGroup[] {
  const closedWonLabel = "closed won";
  const closedLostLabel = "closed lost";
  const contractLabel = "contract";

  const result: StageGroup[] = [];
  let contractStage: StageGroup | null = null;
  const closedDeals: DealCard[] = [];

  for (const stage of stages) {
    const lower = stage.label.toLowerCase();
    if (lower === closedWonLabel || lower === closedLostLabel) {
      closedDeals.push(...stage.deals);
    } else if (lower === contractLabel) {
      // The "Contract" stage already exists in the pipeline
      contractStage = { ...stage, deals: [...stage.deals] };
    } else {
      result.push(stage);
    }
  }

  // If there's a Contract stage, merge closed deals into it.
  // If not, create one for the collapsed Closed Won/Lost deals.
  if (contractStage) {
    contractStage.deals.push(...closedDeals);
    result.push(contractStage);
  } else if (closedDeals.length > 0) {
    result.push({
      id: "__contract_collapsed__",
      label: "Contract",
      displayOrder: 999,
      deals: closedDeals,
    });
  }

  return result;
}
