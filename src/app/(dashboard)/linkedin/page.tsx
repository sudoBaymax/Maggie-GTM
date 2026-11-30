"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Users2, ArrowUpDown, Loader2 } from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface LinkedInRow {
  id: string;
  date: string;
  campaign: string;
  connectsSent: number;
  connectsAccepted: number;
  messagesSent: number;
  messagesSeen: number;
  reactions: number;
  replies: number;
  positiveReplies: number;
  videosSent: number;
  groupChats: number;
  meetingsBooked: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

type SortField = keyof Pick<
  LinkedInRow,
  | "date"
  | "campaign"
  | "connectsSent"
  | "connectsAccepted"
  | "messagesSent"
  | "messagesSeen"
  | "reactions"
  | "replies"
  | "positiveReplies"
  | "videosSent"
  | "groupChats"
  | "meetingsBooked"
>;

type SortDir = "asc" | "desc";

// Column definitions for the spreadsheet
const NUMERIC_COLUMNS: { key: SortField; label: string; short: string }[] = [
  { key: "connectsSent", label: "Connects Sent", short: "Conn Sent" },
  { key: "connectsAccepted", label: "Connects Accepted", short: "Conn Acc" },
  { key: "messagesSent", label: "Messages Sent", short: "Msg Sent" },
  { key: "messagesSeen", label: "Messages Seen", short: "Msg Seen" },
  { key: "reactions", label: "Reactions", short: "React" },
  { key: "replies", label: "Replies", short: "Replies" },
  { key: "positiveReplies", label: "Positive Replies", short: "Pos Replies" },
  { key: "videosSent", label: "Videos Sent", short: "Videos" },
  { key: "groupChats", label: "Group Chats", short: "Groups" },
  { key: "meetingsBooked", label: "Meetings Booked", short: "Meetings" },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pct(numerator: number, denominator: number): string {
  if (denominator === 0) return "--";
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  // Display as YYYY-MM-DD
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function LinkedInPage() {
  // Data state
  const [rows, setRows] = useState<LinkedInRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");

  // Sorting
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Inline edit state
  const [editingCell, setEditingCell] = useState<{
    rowId: string;
    field: string;
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);

  // -------------------------------------------------------------------------
  // Fetch data
  // -------------------------------------------------------------------------

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (campaignFilter) params.set("campaign", campaignFilter);

      const qs = params.toString();
      const res = await fetch(`/api/linkedin/rows${qs ? `?${qs}` : ""}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      const data: LinkedInRow[] = await res.json();
      setRows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, campaignFilter]);

  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    fetchRows();
  }, [fetchRows]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // -------------------------------------------------------------------------
  // Unique campaigns for the filter dropdown
  // -------------------------------------------------------------------------

  const campaigns = useMemo(() => {
    const set = new Set(rows.map((r) => r.campaign));
    return Array.from(set).sort();
  }, [rows]);

  // -------------------------------------------------------------------------
  // Sort
  // -------------------------------------------------------------------------

  const sortedRows = useMemo(() => {
    const sorted = [...rows].sort((a, b) => {
      const aVal = a[sortField];
      const bVal = b[sortField];
      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDir === "asc"
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }
      const aNum = Number(aVal);
      const bNum = Number(bVal);
      return sortDir === "asc" ? aNum - bNum : bNum - aNum;
    });
    return sorted;
  }, [rows, sortField, sortDir]);

  // -------------------------------------------------------------------------
  // Computed metrics from filtered rows
  // -------------------------------------------------------------------------

  const metrics = useMemo(() => {
    const totals = rows.reduce(
      (acc, r) => ({
        connectsSent: acc.connectsSent + r.connectsSent,
        connectsAccepted: acc.connectsAccepted + r.connectsAccepted,
        messagesSent: acc.messagesSent + r.messagesSent,
        messagesSeen: acc.messagesSeen + r.messagesSeen,
        reactions: acc.reactions + r.reactions,
        replies: acc.replies + r.replies,
        meetingsBooked: acc.meetingsBooked + r.meetingsBooked,
      }),
      {
        connectsSent: 0,
        connectsAccepted: 0,
        messagesSent: 0,
        messagesSeen: 0,
        reactions: 0,
        replies: 0,
        meetingsBooked: 0,
      }
    );

    return {
      seenRate: pct(totals.messagesSeen, totals.messagesSent),
      reactionRate: pct(totals.reactions, totals.messagesSent),
      responseRate: pct(totals.replies, totals.messagesSent),
      acceptanceRate: pct(totals.connectsAccepted, totals.connectsSent),
      totalMeetings: totals.meetingsBooked,
    };
  }, [rows]);

  // -------------------------------------------------------------------------
  // Toggle sort
  // -------------------------------------------------------------------------

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  }

  // -------------------------------------------------------------------------
  // Inline edit
  // -------------------------------------------------------------------------

  function startEdit(rowId: string, field: string, currentValue: string | number | null) {
    setEditingCell({ rowId, field });
    setEditValue(currentValue == null ? "" : String(currentValue));
  }

  async function saveEdit() {
    if (!editingCell) return;
    setSaving(true);

    const { rowId, field } = editingCell;
    const row = rows.find((r) => r.id === rowId);
    if (!row) {
      setSaving(false);
      setEditingCell(null);
      return;
    }

    // Determine the value to send
    let value: number | string | null;
    if (field === "notes") {
      value = editValue || null;
    } else {
      const parsed = parseInt(editValue, 10);
      if (isNaN(parsed) || parsed < 0) {
        // Invalid: revert
        setSaving(false);
        setEditingCell(null);
        return;
      }
      value = parsed;
    }

    // Skip if unchanged
    const currentValue = row[field as keyof LinkedInRow];
    if (value === currentValue || (value === null && currentValue === null)) {
      setSaving(false);
      setEditingCell(null);
      return;
    }

    try {
      const res = await fetch(`/api/linkedin/rows/${rowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        console.error("Save failed:", body?.error || res.status);
      } else {
        const updated: LinkedInRow = await res.json();
        setRows((prev) => prev.map((r) => (r.id === rowId ? updated : r)));
      }
    } catch (err) {
      console.error("Save error:", err);
    } finally {
      setSaving(false);
      setEditingCell(null);
    }
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="max-w-[1400px] mx-auto">
      <h1 className="text-lg font-medium text-gray-900 mb-1">LinkedIn</h1>
      <p className="text-xs text-gray-400 mb-6">
        Weekly outreach metrics and data sheet
      </p>

      {/* Metric cards */}
      <div className="grid grid-cols-5 gap-3 mb-6">
        <MetricCard label="Seen rate" value={metrics.seenRate} note="read receipts can be off" />
        <MetricCard label="Reaction rate" value={metrics.reactionRate} />
        <MetricCard label="Response rate" value={metrics.responseRate} />
        <MetricCard label="Acceptance rate" value={metrics.acceptanceRate} />
        <MetricCard label="Meetings booked" value={String(metrics.totalMeetings)} />
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-4">
        <label className="text-xs text-gray-500">
          From
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="ml-1 px-2 py-1 border border-gray-200 rounded text-xs bg-white"
          />
        </label>
        <label className="text-xs text-gray-500">
          To
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="ml-1 px-2 py-1 border border-gray-200 rounded text-xs bg-white"
          />
        </label>
        <label className="text-xs text-gray-500">
          Campaign
          <select
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value)}
            className="ml-1 px-2 py-1 border border-gray-200 rounded text-xs bg-white"
          >
            <option value="">All</option>
            {campaigns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            setFromDate("");
            setToDate("");
            setCampaignFilter("");
          }}
          className="text-xs text-gray-400 hover:text-gray-600 ml-1"
        >
          Clear
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center py-20">
          <Loader2 className="w-5 h-5 mx-auto mb-2 text-gray-300 animate-spin" />
          <p className="text-xs text-gray-400">Loading...</p>
        </div>
      ) : error ? (
        <div className="text-center py-20">
          <p className="text-xs text-red-500">{error}</p>
          <button
            onClick={fetchRows}
            className="mt-2 text-xs text-gray-500 hover:text-gray-700 underline"
          >
            Retry
          </button>
        </div>
      ) : sortedRows.length === 0 ? (
        <div className="text-center py-20">
          <Users2 className="w-8 h-8 mx-auto mb-3 text-gray-200" />
          <p className="text-[13px] text-gray-400">
            No LinkedIn data yet. Rows are added by the weekly Claude job or CSV upload.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg bg-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <SortableHeader
                  label="Date"
                  field="date"
                  current={sortField}
                  dir={sortDir}
                  onToggle={toggleSort}
                />
                <SortableHeader
                  label="Campaign"
                  field="campaign"
                  current={sortField}
                  dir={sortDir}
                  onToggle={toggleSort}
                />
                {NUMERIC_COLUMNS.map((col) => (
                  <SortableHeader
                    key={col.key}
                    label={col.short}
                    field={col.key}
                    current={sortField}
                    dir={sortDir}
                    onToggle={toggleSort}
                  />
                ))}
                <th className="px-3 py-2 text-left font-medium text-gray-500">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-gray-50 hover:bg-gray-50/50"
                >
                  <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                    {formatDate(row.date)}
                  </td>
                  <td className="px-3 py-2 text-gray-700 whitespace-nowrap max-w-[160px] truncate">
                    {row.campaign}
                  </td>
                  {NUMERIC_COLUMNS.map((col) => (
                    <EditableCell
                      key={col.key}
                      rowId={row.id}
                      field={col.key}
                      value={row[col.key]}
                      editing={
                        editingCell?.rowId === row.id &&
                        editingCell?.field === col.key
                      }
                      editValue={editValue}
                      saving={saving}
                      onStart={startEdit}
                      onChange={setEditValue}
                      onSave={saveEdit}
                    />
                  ))}
                  <EditableCell
                    rowId={row.id}
                    field="notes"
                    value={row.notes}
                    editing={
                      editingCell?.rowId === row.id &&
                      editingCell?.field === "notes"
                    }
                    editValue={editValue}
                    saving={saving}
                    onStart={startEdit}
                    onChange={setEditValue}
                    onSave={saveEdit}
                    isText
                  />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MetricCard({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <p className="text-[11px] text-gray-400 mb-1">{label}</p>
      <p className="text-lg font-semibold text-gray-900">{value}</p>
      {note && <p className="text-[10px] text-gray-300 mt-0.5">{note}</p>}
    </div>
  );
}

function SortableHeader({
  label,
  field,
  current,
  dir,
  onToggle,
}: {
  label: string;
  field: SortField;
  current: SortField;
  dir: SortDir;
  onToggle: (f: SortField) => void;
}) {
  const active = current === field;
  return (
    <th
      className="px-3 py-2 text-left font-medium text-gray-500 cursor-pointer select-none hover:text-gray-700 whitespace-nowrap"
      onClick={() => onToggle(field)}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        <ArrowUpDown
          className={`w-3 h-3 ${active ? "text-gray-700" : "text-gray-300"}`}
        />
        {active && (
          <span className="text-[9px] text-gray-400">
            {dir === "asc" ? "asc" : "desc"}
          </span>
        )}
      </span>
    </th>
  );
}

function EditableCell({
  rowId,
  field,
  value,
  editing,
  editValue,
  saving,
  onStart,
  onChange,
  onSave,
  isText,
}: {
  rowId: string;
  field: string;
  value: string | number | null;
  editing: boolean;
  editValue: string;
  saving: boolean;
  onStart: (rowId: string, field: string, value: string | number | null) => void;
  onChange: (v: string) => void;
  onSave: () => void;
  isText?: boolean;
}) {
  if (editing) {
    return (
      <td className="px-1 py-1">
        <input
          type={isText ? "text" : "number"}
          min={isText ? undefined : 0}
          value={editValue}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onSave}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSave();
            if (e.key === "Escape") onSave();
          }}
          disabled={saving}
          autoFocus
          className={`w-full px-2 py-1 border border-blue-300 rounded text-xs bg-blue-50 outline-none ${
            isText ? "min-w-[120px]" : "w-16"
          }`}
        />
      </td>
    );
  }

  const display = value == null ? "--" : isText ? String(value) : String(value);

  return (
    <td
      className={`px-3 py-2 text-gray-700 cursor-pointer hover:bg-blue-50/50 ${
        isText ? "max-w-[200px] truncate" : "text-right tabular-nums"
      }`}
      onClick={() => onStart(rowId, field, value)}
      title={isText ? (value as string) ?? "" : `Click to edit ${field}`}
    >
      {display}
    </td>
  );
}
