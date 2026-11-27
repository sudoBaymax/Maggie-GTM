"use client";

import { useState, useMemo } from "react";
import {
  Search,
  Upload,
  UserPlus,
  ChevronDown,
  Users,
  Eye,
  Pencil,
  Trash2,
  AlertTriangle,
  X,
  SlidersHorizontal,
  ArrowUpDown,
  CheckSquare,
  Square,
  Minus,
} from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

type LeadStatus =
  | "New"
  | "Contacted"
  | "Replied"
  | "Interested"
  | "Booked"
  | "Not Interested"
  | "Bounced"
  | "Do Not Contact";

type LeadSource =
  | "Sales Nav"
  | "LinkedIn"
  | "Manual"
  | "Import"
  | "HubSpot"
  | "Website"
  | "Referral";

interface Lead {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  title: string;
  source: LeadSource;
  qualityScore: number;
  status: LeadStatus;
  emailsSent: number;
  lastContacted: string | null;
}

// ── Constants ────────────────────────────────────────────────────────────────

const ALL_STATUSES: LeadStatus[] = [
  "New",
  "Contacted",
  "Replied",
  "Interested",
  "Booked",
  "Not Interested",
  "Bounced",
  "Do Not Contact",
];

const ALL_SOURCES: LeadSource[] = [
  "Sales Nav",
  "LinkedIn",
  "Manual",
  "Import",
  "HubSpot",
  "Website",
  "Referral",
];

const QUALITY_RANGES = [
  { label: "All Scores", min: 0, max: 100 },
  { label: "High (70-100)", min: 70, max: 100 },
  { label: "Medium (40-69)", min: 40, max: 69 },
  { label: "Low (0-39)", min: 0, max: 39 },
];

// ── Helpers ──────────────────────────────────────────────────────────────────

function statusColor(status: LeadStatus): string {
  switch (status) {
    case "New":
      return "bg-blue-50 text-blue-600";
    case "Contacted":
      return "bg-gray-100 text-gray-600";
    case "Replied":
      return "bg-indigo-50 text-indigo-600";
    case "Interested":
      return "bg-emerald-50 text-emerald-600";
    case "Booked":
      return "bg-green-50 text-green-700";
    case "Not Interested":
      return "bg-gray-50 text-gray-400";
    case "Bounced":
      return "bg-amber-50 text-amber-600";
    case "Do Not Contact":
      return "bg-red-50 text-red-600";
  }
}

function sourceColor(source: LeadSource): string {
  switch (source) {
    case "Sales Nav":
      return "bg-sky-50 text-sky-600";
    case "LinkedIn":
      return "bg-blue-50 text-blue-600";
    case "Manual":
      return "bg-gray-50 text-gray-500";
    case "Import":
      return "bg-violet-50 text-violet-600";
    case "HubSpot":
      return "bg-orange-50 text-orange-600";
    case "Website":
      return "bg-teal-50 text-teal-600";
    case "Referral":
      return "bg-pink-50 text-pink-600";
  }
}

function qualityScoreClasses(score: number): string {
  if (score >= 70) return "text-green-700 font-medium";
  if (score >= 40) return "text-amber-600 font-medium";
  return "text-red-600 font-medium";
}

function qualityScoreBg(score: number): string {
  if (score >= 70) return "bg-green-50";
  if (score >= 40) return "bg-amber-50";
  return "bg-red-50";
}

function findDuplicateEmails(leads: Lead[]): string[] {
  const emailCount: Record<string, number> = {};
  for (const lead of leads) {
    const e = lead.email.toLowerCase();
    emailCount[e] = (emailCount[e] || 0) + 1;
  }
  return Object.entries(emailCount)
    .filter(([, count]) => count > 1)
    .map(([email]) => email);
}

// ── Component ────────────────────────────────────────────────────────────────

export default function LeadsPage() {
  const [leads] = useState<Lead[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "All">("All");
  const [sourceFilter, setSourceFilter] = useState<LeadSource | "All">("All");
  const [qualityRange, setQualityRange] = useState(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [duplicateBannerDismissed, setDuplicateBannerDismissed] =
    useState(false);

  const filteredLeads = useMemo(() => {
    const range = QUALITY_RANGES[qualityRange];
    return leads.filter((lead) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        `${lead.firstName} ${lead.lastName}`.toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        lead.company.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "All" || lead.status === statusFilter;
      const matchesSource =
        sourceFilter === "All" || lead.source === sourceFilter;
      const matchesQuality =
        lead.qualityScore >= range.min && lead.qualityScore <= range.max;
      return matchesSearch && matchesStatus && matchesSource && matchesQuality;
    });
  }, [leads, searchQuery, statusFilter, sourceFilter, qualityRange]);

  const duplicateEmails = useMemo(() => findDuplicateEmails(leads), [leads]);

  const allVisibleSelected =
    filteredLeads.length > 0 &&
    filteredLeads.every((l) => selectedIds.has(l.id));
  const someVisibleSelected =
    filteredLeads.some((l) => selectedIds.has(l.id)) && !allVisibleSelected;

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredLeads.map((l) => l.id)));
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const selectedCount = selectedIds.size;

  return (
    <div className="max-w-7xl mx-auto">
      {/* Duplicate Warning Banner */}
      {duplicateEmails.length > 0 && !duplicateBannerDismissed && (
        <div className="mb-4 flex items-center gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-medium text-amber-800">
              Duplicate leads detected
            </p>
            <p className="text-xs text-amber-600 mt-0.5 truncate">
              {duplicateEmails.length} email
              {duplicateEmails.length > 1 ? "s" : ""} appear in multiple
              entries:{" "}
              {duplicateEmails.slice(0, 3).join(", ")}
              {duplicateEmails.length > 3 &&
                ` and ${duplicateEmails.length - 3} more`}
            </p>
          </div>
          <button
            onClick={() => setDuplicateBannerDismissed(true)}
            className="p-1 rounded-md hover:bg-amber-100 transition-colors"
          >
            <X className="w-3.5 h-3.5 text-amber-500" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-sm font-medium text-gray-900">Leads</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Manage prospects and track outreach
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="inline-flex items-center gap-1.5 border border-gray-200 text-[13px] text-gray-600 rounded-md px-3 py-1.5 hover:bg-gray-50 transition-colors">
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button className="inline-flex items-center gap-1.5 bg-[#c1ff72] text-black text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-[#b3f264] transition-colors">
            <UserPlus className="w-3.5 h-3.5" />
            Add Lead
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-300" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, or company..."
            className="w-full pl-9 pr-3 py-1.5 text-[13px] border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-300 focus:outline-none focus:ring-1 focus:ring-black focus:border-transparent"
          />
        </div>

        <div className="relative">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as LeadStatus | "All")
            }
            className="appearance-none pl-3 pr-7 py-1.5 text-[13px] border border-gray-200 rounded-md bg-white text-gray-600 focus:outline-none focus:ring-1 focus:ring-black focus:border-transparent cursor-pointer"
          >
            <option value="All">All Statuses</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>

        <div className="relative">
          <select
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as LeadSource | "All")
            }
            className="appearance-none pl-3 pr-7 py-1.5 text-[13px] border border-gray-200 rounded-md bg-white text-gray-600 focus:outline-none focus:ring-1 focus:ring-black focus:border-transparent cursor-pointer"
          >
            <option value="All">All Sources</option>
            {ALL_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>

        <div className="relative">
          <SlidersHorizontal className="w-3 h-3 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <select
            value={qualityRange}
            onChange={(e) => setQualityRange(Number(e.target.value))}
            className="appearance-none pl-7 pr-7 py-1.5 text-[13px] border border-gray-200 rounded-md bg-white text-gray-600 focus:outline-none focus:ring-1 focus:ring-black focus:border-transparent cursor-pointer"
          >
            {QUALITY_RANGES.map((r, i) => (
              <option key={i} value={i}>
                {r.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedCount > 0 && (
        <div className="flex items-center gap-3 rounded-md border border-gray-200 bg-gray-50 px-4 py-2 mb-4">
          <span className="text-[13px] font-medium text-gray-900">
            {selectedCount} selected
          </span>
          <div className="h-3.5 w-px bg-gray-200" />
          <button className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] text-red-600 hover:bg-red-50 rounded-md transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
          <button className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] text-gray-600 hover:bg-gray-100 rounded-md transition-colors">
            <ArrowUpDown className="w-3.5 h-3.5" />
            Change Status
          </button>
          <button className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] text-gray-600 hover:bg-gray-100 rounded-md transition-colors">
            <UserPlus className="w-3.5 h-3.5" />
            Add to Campaign
          </button>
          <div className="flex-1" />
          <button
            onClick={() => setSelectedIds(new Set())}
            className="text-[13px] text-gray-400 hover:text-gray-600 transition-colors"
          >
            Clear
          </button>
        </div>
      )}

      {/* Table */}
      <div className="border border-gray-100 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/60">
                <th className="w-10 px-4 py-2.5 text-left">
                  <button
                    onClick={toggleSelectAll}
                    className="text-gray-300 hover:text-gray-500 transition-colors"
                    aria-label="Select all"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="w-4 h-4 text-gray-900" />
                    ) : someVisibleSelected ? (
                      <Minus className="w-4 h-4 text-gray-900" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Name
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Email
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Company
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Title
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Source
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Quality
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Status
                </th>
                <th className="px-4 py-2.5 text-center text-xs font-medium text-gray-400">
                  Sent
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-400">
                  Last Contacted
                </th>
                <th className="px-4 py-2.5 text-right text-xs font-medium text-gray-400">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.map((lead) => (
                <tr
                  key={lead.id}
                  className={`border-b border-gray-100 last:border-b-0 hover:bg-gray-50/50 transition-colors ${
                    selectedIds.has(lead.id) ? "bg-gray-50" : ""
                  }`}
                >
                  <td className="w-10 px-4 py-2.5">
                    <button
                      onClick={() => toggleSelect(lead.id)}
                      className="text-gray-300 hover:text-gray-500 transition-colors"
                      aria-label={`Select ${lead.firstName} ${lead.lastName}`}
                    >
                      {selectedIds.has(lead.id) ? (
                        <CheckSquare className="w-4 h-4 text-gray-900" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="text-[13px] font-medium text-gray-900">
                      {lead.firstName} {lead.lastName}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[13px] text-gray-400">
                    {lead.email}
                  </td>
                  <td className="px-4 py-2.5 text-[13px] text-gray-900">
                    {lead.company}
                  </td>
                  <td className="px-4 py-2.5 text-[13px] text-gray-400">
                    {lead.title}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded ${sourceColor(
                        lead.source
                      )}`}
                    >
                      {lead.source}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center justify-center w-9 h-5 rounded text-xs ${qualityScoreClasses(
                        lead.qualityScore
                      )} ${qualityScoreBg(lead.qualityScore)}`}
                    >
                      {lead.qualityScore}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded ${statusColor(
                        lead.status
                      )}`}
                    >
                      {lead.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-center text-[13px] text-gray-400">
                    {lead.emailsSent}
                  </td>
                  <td className="px-4 py-2.5 text-[13px] text-gray-400">
                    {lead.lastContacted || "Never"}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        className="p-1.5 rounded-md hover:bg-gray-100 transition-colors"
                        title="View lead"
                      >
                        <Eye className="w-3.5 h-3.5 text-gray-400" />
                      </button>
                      <button
                        className="p-1.5 rounded-md hover:bg-gray-100 transition-colors"
                        title="Edit lead"
                      >
                        <Pencil className="w-3.5 h-3.5 text-gray-400" />
                      </button>
                      <button
                        className="p-1.5 rounded-md hover:bg-red-50 transition-colors"
                        title="Delete lead"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-gray-400 hover:text-red-500" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {filteredLeads.length === 0 && (
          <div className="text-center py-16 px-6">
            <Users className="w-6 h-6 text-gray-200 mx-auto mb-3" />
            <p className="text-[13px] text-gray-400 mb-1">
              {leads.length === 0 ? "No leads yet" : "No matching leads"}
            </p>
            <p className="text-xs text-gray-300 max-w-sm mx-auto mb-5">
              {leads.length === 0
                ? "Import from Sales Navigator, LinkedIn, or add leads manually."
                : "Try adjusting your search or filters."}
            </p>
            {leads.length === 0 && (
              <div className="flex items-center justify-center gap-2">
                <button className="inline-flex items-center gap-1.5 border border-gray-200 text-[13px] text-gray-600 rounded-md px-3 py-1.5 hover:bg-gray-50 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Import
                </button>
                <button className="inline-flex items-center gap-1.5 bg-[#c1ff72] text-black text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-[#b3f264] transition-colors">
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Lead
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      {filteredLeads.length > 0 && (
        <div className="flex items-center justify-between mt-3 text-xs text-gray-400">
          <span>
            Showing {filteredLeads.length} of {leads.length} lead
            {leads.length !== 1 && "s"}
          </span>
          <span>
            {selectedCount > 0 && `${selectedCount} selected`}
          </span>
        </div>
      )}
    </div>
  );
}
