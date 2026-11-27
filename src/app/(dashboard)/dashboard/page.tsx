"use client";

import { useSession } from "next-auth/react";
import { Mail, UserCheck, Calendar, TrendingUp } from "lucide-react";

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="border border-gray-100 rounded-lg p-4">
      <div className="flex items-center gap-1.5 mb-3">
        <Icon className="w-3.5 h-3.5 text-gray-400" />
        <span className="text-sm text-gray-500">{label}</span>
      </div>
      <p className="text-xl font-semibold text-black">{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  const { data: session } = useSession();

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-xl font-medium text-black">
          Welcome back, {session?.user?.name?.split(" ")[0] || "there"}
        </h1>
        <p className="text-sm text-gray-400 mt-1">
          Here&apos;s your GTM overview for this week
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Emails Sent" value="0" icon={Mail} />
        <StatCard label="Positive Replies" value="0" icon={UserCheck} />
        <StatCard label="Meetings Booked" value="0" icon={Calendar} />
        <StatCard label="Response Rate" value="0%" icon={TrendingUp} />
      </div>

      {/* Quick Actions + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity */}
        <div className="lg:col-span-2 rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-medium text-gray-900 uppercase tracking-wide mb-4">
            Recent Activity
          </h2>
          <div className="text-center py-12">
            <Mail className="w-8 h-8 mx-auto mb-3 text-gray-200" />
            <p className="text-sm text-gray-400">No activity yet</p>
            <p className="text-sm text-gray-400 mt-1">
              Connect your Gmail and start a campaign to see activity here
            </p>
          </div>
        </div>

        {/* Alerts */}
        <div className="rounded-lg border border-gray-100 p-5">
          <h2 className="text-sm font-medium text-gray-900 uppercase tracking-wide mb-4">
            Alerts
          </h2>
          <div>
            <div className="flex items-start gap-3 p-3 border-b border-gray-50">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
              <div>
                <p className="text-sm text-gray-700">Gmail not connected</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  Sign in with Google to connect your inbox
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
              <div>
                <p className="text-sm text-gray-700">Enable MFA</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  Set up two-factor authentication in Settings
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
