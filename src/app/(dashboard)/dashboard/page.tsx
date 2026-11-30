"use client";

import { useSession } from "next-auth/react";
import { useState, useEffect } from "react";
import {
  Mail,
  UserCheck,
  Calendar,
  TrendingUp,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";

interface InstantlyData {
  campaigns?: Array<Record<string, unknown>>;
  accounts?: Array<Record<string, unknown>>;
  replies?: Array<Record<string, unknown>>;
}

interface HubSpotData {
  contacts?: { results?: unknown[]; total?: number };
  deals?: { results?: unknown[]; total?: number };
  contactCount?: number;
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const [instantly, setInstantly] = useState<InstantlyData | null>(null);
  const [hubspot, setHubspot] = useState<HubSpotData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  const fetchData = async () => {
    setLoading(true);
    setErrors([]);
    const errs: string[] = [];

    const [iRes, hRes] = await Promise.allSettled([
      fetch("/api/data?provider=instantly").then(r => r.json()),
      fetch("/api/data?provider=hubspot").then(r => r.json()),
    ]);

    if (iRes.status === "fulfilled" && iRes.value.success) {
      setInstantly(iRes.value.data as InstantlyData);
    } else {
      const msg = iRes.status === "fulfilled" ? iRes.value.error : "Failed to fetch Instantly";
      if (msg) errs.push(msg);
    }

    if (hRes.status === "fulfilled" && hRes.value.success) {
      setHubspot(hRes.value.data as HubSpotData);
    } else {
      const msg = hRes.status === "fulfilled" ? hRes.value.error : "Failed to fetch HubSpot";
      if (msg) errs.push(msg);
    }

    setErrors(errs);
    setLoading(false);
  };

  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    void fetchData();
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Compute stats from live data
  const totalSent = instantly?.campaigns?.reduce(
    (sum, c) => sum + (Number(c.emails_sent) || 0), 0
  ) ?? 0;

  const totalReplied = instantly?.campaigns?.reduce(
    (sum, c) => sum + (Number(c.replied) || 0), 0
  ) ?? 0;

  const totalBounced = instantly?.campaigns?.reduce(
    (sum, c) => sum + (Number(c.bounced) || 0), 0
  ) ?? 0;

  const totalContacted = instantly?.campaigns?.reduce(
    (sum, c) => sum + (Number(c.contacted) || 0), 0
  ) ?? 0;

  const replyRate = totalContacted > 0
    ? ((totalReplied / totalContacted) * 100).toFixed(1) + "%"
    : "—";

  const bounceRate = totalContacted > 0
    ? ((totalBounced / totalContacted) * 100).toFixed(1) + "%"
    : "—";

  const recentReplies = instantly?.replies ?? [];
  const activeAccounts = instantly?.accounts?.filter(
    a => a.status === "active" || a.status === "Active"
  ) ?? [];

  const hubspotContactCount = hubspot?.contactCount ?? hubspot?.contacts?.total ?? 0;
  const hubspotDealCount = hubspot?.deals?.total ?? hubspot?.deals?.results?.length ?? 0;

  const bounceHigh = totalContacted > 0 && (totalBounced / totalContacted) > 0.03;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-medium text-black">
            Welcome back, {session?.user?.name?.split(" ")[0] || "there"}
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            Live data from Instantly + HubSpot
          </p>
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh
        </button>
      </div>

      {/* Errors */}
      {errors.length > 0 && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-100 rounded-md">
          {errors.map((e, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-700">{e}</p>
            </div>
          ))}
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="Emails Sent"
          value={loading ? "..." : totalSent.toLocaleString()}
          icon={Mail}
        />
        <StatCard
          label="Replies"
          value={loading ? "..." : totalReplied.toLocaleString()}
          icon={UserCheck}
          sub={`Reply rate: ${replyRate}`}
        />
        <StatCard
          label="HubSpot Contacts"
          value={loading ? "..." : hubspotContactCount.toLocaleString()}
          icon={Calendar}
        />
        <StatCard
          label="Bounce Rate"
          value={loading ? "..." : bounceRate}
          icon={TrendingUp}
          alert={bounceHigh}
          sub={bounceHigh ? "Above 3% — check inbox health" : undefined}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Replies */}
        <div className="lg:col-span-2 rounded-md border border-gray-100 p-4">
          <h2 className="text-sm font-medium text-gray-900 mb-3">
            Recent Replies ({recentReplies.length})
          </h2>
          {recentReplies.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">
              {loading ? "Loading..." : "No replies yet"}
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {recentReplies.slice(0, 10).map((r, i) => (
                <div key={i} className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
                  <div className="min-w-0">
                    <p className="text-[13px] text-gray-900 truncate">
                      {String(r.from_address_email || r.from || "Unknown")}
                    </p>
                    <p className="text-xs text-gray-400 truncate">
                      {String(r.subject || "No subject")}
                    </p>
                  </div>
                  <span className="text-[10px] text-gray-300 shrink-0 ml-2">
                    {r.timestamp_email
                      ? new Date(String(r.timestamp_email)).toLocaleDateString()
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Links */}
        <div className="rounded-md border border-gray-100 p-4">
          <h2 className="text-sm font-medium text-gray-900 mb-3">Quick Actions</h2>
          <div className="space-y-2">
            <QuickLink href="/command-center" label="Get AI Briefing" desc="What to focus on today" />
            <QuickLink href="/agent" label="Ask Maggie" desc="Chat with live data context" />
            <QuickLink href="/data" label="View Full Data" desc="Instantly + HubSpot details" />
            <QuickLink href="/campaigns/launch" label="Launch Campaign" desc="Upload leads + send" />
            <QuickLink href="/connectors" label="Manage Connectors" desc="Connect your tools" />
          </div>

          {/* Account Health */}
          {activeAccounts.length > 0 && (
            <div className="mt-4 pt-3 border-t border-gray-50">
              <p className="text-xs text-gray-500 mb-1">
                {activeAccounts.length} active sending account{activeAccounts.length !== 1 ? "s" : ""}
              </p>
              <p className="text-xs text-gray-400">
                {hubspotDealCount} deal{hubspotDealCount !== 1 ? "s" : ""} in HubSpot
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  sub,
  alert,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  sub?: string;
  alert?: boolean;
}) {
  return (
    <div className={`border rounded-md p-4 ${alert ? "border-red-200 bg-red-50/30" : "border-gray-100"}`}>
      <div className="flex items-center gap-1.5 mb-2">
        <Icon className={`w-3.5 h-3.5 ${alert ? "text-red-400" : "text-gray-400"}`} />
        <span className="text-xs text-gray-500">{label}</span>
      </div>
      <p className={`text-xl font-semibold ${alert ? "text-red-600" : "text-black"}`}>{value}</p>
      {sub && <p className="text-[10px] text-gray-400 mt-1">{sub}</p>}
    </div>
  );
}

function QuickLink({ href, label, desc }: { href: string; label: string; desc: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between p-2 rounded-md hover:bg-gray-50 transition-colors group"
    >
      <div>
        <p className="text-[13px] font-medium text-gray-900 group-hover:text-black">{label}</p>
        <p className="text-[10px] text-gray-400">{desc}</p>
      </div>
    </Link>
  );
}
