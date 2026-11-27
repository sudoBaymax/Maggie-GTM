"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Megaphone,
  Plus,
  Play,
  Pause,
  Pencil,
  BarChart3,
  Archive,
  Mail,
  Users,
  CalendarDays,
  Search,
} from "lucide-react";

type FilterTab = "all" | "active" | "draft" | "paused" | "completed";
type CampaignStatus = "active" | "draft" | "paused" | "completed";

interface Campaign {
  id: string;
  name: string;
  status: CampaignStatus;
  emailsSent: number;
  responseRate: number;
  bookingRate: number;
  createdBy: string;
  startDate: string;
  endDate: string;
}

const filterTabs: { key: FilterTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "draft", label: "Draft" },
  { key: "paused", label: "Paused" },
  { key: "completed", label: "Completed" },
];

const statusStyles: Record<CampaignStatus, string> = {
  active: "bg-emerald-50 text-emerald-600",
  draft: "bg-gray-100 text-gray-400",
  paused: "bg-amber-50 text-amber-600",
  completed: "bg-blue-50 text-blue-600",
};

function CampaignCard({ campaign }: { campaign: Campaign }) {
  return (
    <div className="border border-gray-100 rounded-md p-4 hover:border-gray-200 transition-colors">
      <div className="flex items-start justify-between mb-3">
        <div className="min-w-0">
          <h3 className="text-[13px] font-medium text-gray-900 truncate">
            {campaign.name}
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            {campaign.createdBy}
          </p>
        </div>
        <span
          className={`text-[10px] font-medium px-1.5 py-0.5 rounded capitalize shrink-0 ml-3 ${
            statusStyles[campaign.status]
          }`}
        >
          {campaign.status}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-3">
        <div>
          <div className="flex items-center gap-1 mb-0.5">
            <Mail className="w-3 h-3 text-gray-300" />
            <span className="text-xs text-gray-400">Sent</span>
          </div>
          <p className="text-[13px] font-medium text-gray-900">
            {campaign.emailsSent.toLocaleString()}
          </p>
        </div>
        <div>
          <div className="flex items-center gap-1 mb-0.5">
            <Users className="w-3 h-3 text-gray-300" />
            <span className="text-xs text-gray-400">Response</span>
          </div>
          <p className="text-[13px] font-medium text-gray-900">
            {campaign.responseRate}%
          </p>
        </div>
        <div>
          <div className="flex items-center gap-1 mb-0.5">
            <CalendarDays className="w-3 h-3 text-gray-300" />
            <span className="text-xs text-gray-400">Bookings</span>
          </div>
          <p className="text-[13px] font-medium text-gray-900">
            {campaign.bookingRate}%
          </p>
        </div>
      </div>

      <div className="text-xs text-gray-300 mb-3">
        {campaign.startDate} &mdash; {campaign.endDate}
      </div>

      {/* Quick Actions */}
      <div className="flex items-center gap-0.5 pt-3 border-t border-gray-100">
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-colors"
          title="Edit"
        >
          <Pencil className="w-3 h-3" />
          Edit
        </button>
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-colors"
          title={campaign.status === "paused" ? "Resume" : "Pause"}
        >
          {campaign.status === "paused" ? (
            <>
              <Play className="w-3 h-3" />
              Resume
            </>
          ) : (
            <>
              <Pause className="w-3 h-3" />
              Pause
            </>
          )}
        </button>
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-colors"
          title="View Stats"
        >
          <BarChart3 className="w-3 h-3" />
          Stats
        </button>
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors ml-auto"
          title="Archive"
        >
          <Archive className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

export default function CampaignsPage() {
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const campaigns: Campaign[] = [];

  const filteredCampaigns =
    activeFilter === "all"
      ? campaigns
      : campaigns.filter((c) => c.status === activeFilter);

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-sm font-medium text-gray-900">Campaigns</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Create and manage outreach campaigns
          </p>
        </div>
        <Link
          href="/campaigns/launch"
          className="inline-flex items-center gap-1.5 bg-black text-white text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-gray-900 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Launch Campaign
        </Link>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4 border-b border-gray-100">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveFilter(tab.key)}
              className={`pb-2 text-[13px] transition-colors ${
                activeFilter === tab.key
                  ? "text-gray-900 border-b border-black"
                  : "text-gray-400 hover:text-gray-600"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-300" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search campaigns..."
            className="pl-9 pr-3 py-1.5 text-[13px] border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-300 focus:outline-none focus:ring-1 focus:ring-black focus:border-transparent w-56"
          />
        </div>
      </div>

      {/* Campaign Cards Grid */}
      {filteredCampaigns.length === 0 ? (
        <div className="border border-gray-100 rounded-md py-16 text-center">
          <Megaphone className="w-6 h-6 text-gray-200 mx-auto mb-3" />
          <p className="text-[13px] text-gray-400 mb-1">
            No campaigns yet
          </p>
          <p className="text-xs text-gray-300 max-w-sm mx-auto mb-5">
            Create your first campaign to start engaging prospects.
          </p>
          <button className="inline-flex items-center gap-1.5 bg-[#c1ff72] text-black text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-[#b3f264] transition-colors">
            <Plus className="w-3.5 h-3.5" />
            Create Campaign
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCampaigns.map((campaign) => (
            <CampaignCard key={campaign.id} campaign={campaign} />
          ))}
        </div>
      )}
    </div>
  );
}
