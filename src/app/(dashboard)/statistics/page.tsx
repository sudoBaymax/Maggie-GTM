"use client";

import { useState } from "react";
import {
  Mail,
  Send,
  AlertTriangle,
  Eye,
  MessageSquare,
  Calendar,
  ChevronDown,
  Users,
  Copy,
  Info,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from "recharts";

// ---------- Types ----------
type DateRange = "this_week" | "last_week" | "last_30" | "all_time";
type UserFilter = "organization" | "joseph" | "konrad" | "arnold";

interface KPI {
  label: string;
  value: number;
  rate: string;
  icon: React.ComponentType<{ className?: string }>;
}

// ---------- Placeholder data ----------
const kpis: KPI[] = [
  { label: "Emails Sent",    value: 0, rate: "--",  icon: Send },
  { label: "Delivered",       value: 0, rate: "0%",  icon: Mail },
  { label: "Bounced",         value: 0, rate: "0%",  icon: AlertTriangle },
  { label: "Opened",          value: 0, rate: "0%",  icon: Eye },
  { label: "Replied",         value: 0, rate: "0%",  icon: MessageSquare },
  { label: "Meetings Booked", value: 0, rate: "0%",  icon: Calendar },
];

const weeklyEmailData = [
  { week: "Nov 2",  sent: 0 },
  { week: "Nov 9",  sent: 0 },
  { week: "Nov 16", sent: 0 },
  { week: "Nov 23", sent: 0 },
];

const responseRatesByUser = [
  { user: "Joseph", openRate: 0, replyRate: 0, bounceRate: 0 },
  { user: "Konrad", openRate: 0, replyRate: 0, bounceRate: 0 },
  { user: "Arnold", openRate: 0, replyRate: 0, bounceRate: 0 },
];

const deliverabilityMetrics = [
  { label: "Delivery Rate", value: 0 },
  { label: "Bounce Rate",   value: 0 },
  { label: "Open Rate",     value: 0 },
];

const abTestingData = [
  { metric: "Emails Sent",    joseph: 0,    konrad: 0,    arnold: 0 },
  { metric: "Delivered",       joseph: 0,    konrad: 0,    arnold: 0 },
  { metric: "Open Rate",       joseph: "0%", konrad: "0%", arnold: "0%" },
  { metric: "Reply Rate",      joseph: "0%", konrad: "0%", arnold: "0%" },
  { metric: "Bounce Rate",     joseph: "0%", konrad: "0%", arnold: "0%" },
  { metric: "Meetings Booked", joseph: 0,    konrad: 0,    arnold: 0 },
];

const userOptions: { value: UserFilter; label: string }[] = [
  { value: "organization", label: "Organization (All Users)" },
  { value: "joseph",       label: "Joseph Martinez" },
  { value: "konrad",       label: "Konrad" },
  { value: "arnold",       label: "Arnold" },
];

const dateOptions: { value: DateRange; label: string }[] = [
  { value: "this_week", label: "This Week" },
  { value: "last_week", label: "Last Week" },
  { value: "last_30",   label: "Last 30 Days" },
  { value: "all_time",  label: "All Time" },
];

// ---------- Sub-components ----------
function FilterDropdown({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="appearance-none bg-white border border-gray-200 rounded-md pl-3 pr-8 py-1.5 text-[13px] font-medium text-gray-900 focus:outline-none focus:ring-1 focus:ring-black cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    </div>
  );
}

function KPICard({ kpi }: { kpi: KPI }) {
  const Icon = kpi.icon;
  return (
    <div className="border border-gray-100 rounded-md p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-gray-400">{kpi.label}</span>
        <Icon className="w-4 h-4 text-gray-400" />
      </div>
      <p className="text-xl font-semibold text-gray-900">{kpi.value.toLocaleString()}</p>
      <p className="text-xs text-gray-400 mt-0.5">{kpi.rate}</p>
    </div>
  );
}

function DeliverabilityBar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[13px] text-gray-900">{label}</span>
        <span className="text-[13px] font-medium text-gray-900">{value}%</span>
      </div>
      <div className="w-full h-1.5 bg-gray-200 rounded-md overflow-hidden">
        <div
          className="h-full rounded-md bg-black transition-all duration-500"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

// ---------- Page ----------
export default function StatisticsPage() {
  const [userFilter, setUserFilter] = useState<UserFilter>("organization");
  const [dateRange, setDateRange] = useState<DateRange>("this_week");

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-sm font-medium text-gray-900">Statistics</h1>
        <p className="text-xs text-gray-400 mt-1">
          Email outreach performance across your GTM team
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="flex items-center gap-2">
          <Users className="w-3.5 h-3.5 text-gray-400" />
          <FilterDropdown
            value={userFilter}
            options={userOptions}
            onChange={(v) => setUserFilter(v as UserFilter)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-gray-400" />
          <FilterDropdown
            value={dateRange}
            options={dateOptions}
            onChange={(v) => setDateRange(v as DateRange)}
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
        {kpis.map((kpi) => (
          <KPICard key={kpi.label} kpi={kpi} />
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
        {/* Line Chart */}
        <div className="border border-gray-100 rounded-md p-4">
          <h2 className="text-sm font-medium text-gray-900 mb-4">
            Emails Sent Over Time
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyEmailData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 11, fill: "#9ca3af" }}
                  axisLine={{ stroke: "#f3f4f6" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#9ca3af" }}
                  axisLine={{ stroke: "#f3f4f6" }}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#fff",
                    border: "1px solid #f3f4f6",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="sent"
                  stroke="#000"
                  strokeWidth={1.5}
                  dot={{ r: 3, fill: "#000" }}
                  activeDot={{ r: 5 }}
                  name="Sent"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Bar Chart */}
        <div className="border border-gray-100 rounded-md p-4">
          <h2 className="text-sm font-medium text-gray-900 mb-4">
            Response Rates by User
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={responseRatesByUser}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis
                  dataKey="user"
                  tick={{ fontSize: 11, fill: "#9ca3af" }}
                  axisLine={{ stroke: "#f3f4f6" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#9ca3af" }}
                  axisLine={{ stroke: "#f3f4f6" }}
                  tickLine={false}
                  unit="%"
                  domain={[0, 100]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#fff",
                    border: "1px solid #f3f4f6",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
                <Legend
                  iconType="circle"
                  iconSize={6}
                  wrapperStyle={{ fontSize: "11px" }}
                />
                <Bar dataKey="openRate"   name="Open Rate"   fill="#000"     radius={[3, 3, 0, 0]} />
                <Bar dataKey="replyRate"  name="Reply Rate"  fill="#c1ff72"  radius={[3, 3, 0, 0]} />
                <Bar dataKey="bounceRate" name="Bounce Rate" fill="#d1d5db"  radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Deliverability Section */}
      <div className="border border-gray-100 rounded-md p-4 mb-8">
        <h2 className="text-sm font-medium text-gray-900 mb-4">Deliverability</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {deliverabilityMetrics.map((m) => (
            <DeliverabilityBar key={m.label} label={m.label} value={m.value} />
          ))}
        </div>
      </div>

      {/* Duplicate Lead Detection */}
      <div className="border border-gray-100 rounded-md p-4 mb-8">
        <div className="flex items-center gap-2 mb-4">
          <h2 className="text-sm font-medium text-gray-900">
            Duplicate Lead Detection
          </h2>
          <div className="group relative">
            <Info className="w-3.5 h-3.5 text-gray-400 cursor-help" />
            <div className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-60 p-2 bg-gray-900 text-white text-xs rounded-md z-10">
              Leads that have received outreach from more than one team member.
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Lead Email</th>
                <th className="text-left py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Lead Name</th>
                <th className="text-left py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Company</th>
                <th className="text-left py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Contacted By</th>
                <th className="text-left py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Last Contacted</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5} className="text-center py-10">
                  <Copy className="w-6 h-6 mx-auto mb-2 text-gray-200" />
                  <p className="text-[13px] text-gray-400">No duplicates detected</p>
                  <p className="text-xs text-gray-300 mt-0.5">
                    Duplicates will appear when multiple team members contact the same lead.
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* A/B Testing View */}
      <div className="border border-gray-100 rounded-md p-4 mb-8">
        <h2 className="text-sm font-medium text-gray-900 mb-4">
          A/B Testing &mdash; Per-User Comparison
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Metric</th>
                <th className="text-center py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Joseph Martinez</th>
                <th className="text-center py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Konrad</th>
                <th className="text-center py-2 px-3 text-xs text-gray-400 uppercase tracking-wide font-medium">Arnold</th>
              </tr>
            </thead>
            <tbody>
              {abTestingData.map((row) => (
                <tr key={row.metric} className="border-b border-gray-100 last:border-b-0">
                  <td className="py-2 px-3 text-gray-900 font-medium">{row.metric}</td>
                  <td className="py-2 px-3 text-center text-gray-900">{row.joseph}</td>
                  <td className="py-2 px-3 text-center text-gray-900">{row.konrad}</td>
                  <td className="py-2 px-3 text-center text-gray-900">{row.arnold}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
