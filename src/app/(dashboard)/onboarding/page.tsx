"use client";

import { useState } from "react";
import { Check, ChevronRight, ExternalLink } from "lucide-react";
import Link from "next/link";

interface Step {
  id: string;
  title: string;
  description: string;
  action: string;
  link: string;
  checkText: string;
}

const STEPS: Step[] = [
  {
    id: "google",
    title: "Sign in with Google",
    description:
      "Sign in with your @magnihq.com Google account. This connects your Gmail and lets Maggie send campaign emails on your behalf. Only campaign emails are accessible — your personal inbox is never touched.",
    action: "Sign in with Google on the login page",
    link: "/login",
    checkText: "Signed in",
  },
  {
    id: "instantly",
    title: "Connect Instantly",
    description:
      "Instantly handles high-volume cold email sending with warmup and deliverability protection. Go to Connectors, click Connect on Instantly, and paste your API v2 key. Maggie pulls campaign stats, sending account health, and reply data from Instantly.",
    action: "Go to Connectors → Instantly → Paste API key",
    link: "/connectors",
    checkText: "Connected",
  },
  {
    id: "hubspot",
    title: "Connect HubSpot",
    description:
      "HubSpot is your CRM. Connect it with a service key (Settings → Integrations → Service Keys in HubSpot). Maggie pulls contacts, deals, and company data so you can see your full pipeline alongside email outreach.",
    action: "Go to Connectors → HubSpot → Paste service key",
    link: "/connectors",
    checkText: "Connected",
  },
  {
    id: "claude",
    title: "Connect Claude API (optional)",
    description:
      "Connect your Anthropic API key to enable the AI Command Center. Claude analyzes your Instantly and HubSpot data and gives you a daily briefing: what's working, what's broken, and what to do today. Without it, you still see all the data — just no AI analysis.",
    action: "Go to Connectors → Claude API → Paste API key",
    link: "/connectors",
    checkText: "Connected",
  },
  {
    id: "data",
    title: "Check your live data",
    description:
      "Go to Live Data and click Fetch on each connected provider. You should see your Instantly campaigns with real sent/reply/bounce numbers, and your HubSpot contacts and deals. If something shows an error, the error message tells you exactly what's wrong.",
    action: "Go to Live Data → Click Fetch",
    link: "/data",
    checkText: "Data loaded",
  },
  {
    id: "command",
    title: "Get your first briefing",
    description:
      "Go to Command Center and click Get Briefing. Claude pulls your live data and gives you: today's snapshot, domain health, strengths, weaknesses, a weekly plan, and your top 3 priorities for today. This is your daily starting point.",
    action: "Go to Command Center → Get Briefing",
    link: "/command-center",
    checkText: "Briefing received",
  },
];

const PAGES_GUIDE = [
  {
    name: "Dashboard",
    path: "/dashboard",
    desc: "Overview with KPI cards. Shows emails sent, replies, meetings booked, and response rate. Currently shows zeros until data syncs.",
  },
  {
    name: "Command Center",
    path: "/command-center",
    desc: "AI-powered daily briefing. Pulls live data from Instantly + HubSpot, Claude analyzes it and tells you what to focus on today.",
  },
  {
    name: "Maggie Inbox",
    path: "/inbox",
    desc: "Campaign-only email view. Shows only emails Maggie sent — your personal inbox is never visible. Send, reply, draft, delete campaign emails.",
  },
  {
    name: "Leads",
    path: "/leads",
    desc: "All your prospects. Import via CSV, search by name/email/company, filter by status and source, see quality scores. Upload a lead list here before launching a campaign.",
  },
  {
    name: "Campaigns",
    path: "/campaigns",
    desc: "Email campaigns. Launch Campaign lets you: upload leads → write a template with {{firstName}} variables → preview how leads distribute across senders → send with optional AI personalization.",
  },
  {
    name: "Live Data",
    path: "/data",
    desc: "Real-time data from Instantly and HubSpot. Click Fetch to pull campaigns, accounts, replies, contacts, deals. Shows exact provider errors when something fails.",
  },
  {
    name: "Statistics",
    path: "/statistics",
    desc: "Email stats by org and by user. Reply rates, bounce rates, A/B comparison across team members. Duplicate lead detection.",
  },
  {
    name: "Videos",
    path: "/videos",
    desc: "Review personalized outreach videos. Approve or reject AI-generated videos before they're sent on LinkedIn.",
  },
  {
    name: "Connectors",
    path: "/connectors",
    desc: "Connect your tools: Instantly, HubSpot, Claude, Calendly, Cal.com, Nooks, AimFox, Sync, ElevenLabs, and MCP servers.",
  },
  {
    name: "Settings",
    path: "/settings",
    desc: "Profile, Gmail connection status, MFA setup, security settings.",
  },
];

export default function OnboardingPage() {
  const [completed, setCompleted] = useState<Set<string>>(new Set());

  const toggleStep = (id: string) => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const progress = Math.round((completed.size / STEPS.length) * 100);

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="text-lg font-medium text-gray-900">Get Started with Maggie</h1>
        <p className="text-xs text-gray-400 mt-0.5">
          {completed.size} of {STEPS.length} steps done
        </p>
        <div className="mt-3 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-black rounded-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Setup steps */}
      <div className="space-y-3 mb-10">
        {STEPS.map((step, i) => {
          const done = completed.has(step.id);
          return (
            <div
              key={step.id}
              className={`border rounded-md p-4 transition-colors ${
                done ? "border-gray-200 bg-gray-50/50" : "border-gray-100"
              }`}
            >
              <div className="flex items-start gap-3">
                <button
                  onClick={() => toggleStep(step.id)}
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                    done
                      ? "bg-black border-black text-white"
                      : "border-gray-300 hover:border-gray-400"
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5" />}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className={`text-[13px] font-medium ${done ? "text-gray-400 line-through" : "text-gray-900"}`}>
                      {i + 1}. {step.title}
                    </h3>
                    <Link
                      href={step.link}
                      className="text-[11px] text-gray-400 hover:text-gray-600 flex items-center gap-0.5"
                    >
                      Go <ChevronRight className="w-3 h-3" />
                    </Link>
                  </div>
                  <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                    {step.description}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Page guide */}
      <div className="mb-8">
        <h2 className="text-sm font-medium text-gray-900 mb-3">Page Guide</h2>
        <div className="space-y-2">
          {PAGES_GUIDE.map((page) => (
            <Link
              key={page.path}
              href={page.path}
              className="flex items-start gap-3 p-3 border border-gray-100 rounded-md hover:border-gray-200 transition-colors group"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-medium text-gray-900 group-hover:text-black">
                    {page.name}
                  </span>
                  <ExternalLink className="w-3 h-3 text-gray-300 group-hover:text-gray-400" />
                </div>
                <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">
                  {page.desc}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
