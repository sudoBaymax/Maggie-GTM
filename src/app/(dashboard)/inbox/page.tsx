"use client";

import { useState } from "react";
import {
  Inbox,
  Send,
  FileEdit,
  Trash2,
  RefreshCw,
  Search,
  Star,
  Paperclip,
  ChevronDown,
  Reply,
  Archive,
  Mail,
} from "lucide-react";

type Tab = "inbox" | "sent" | "drafts" | "trash";

interface EmailPreview {
  id: string;
  from: string;
  to: string;
  subject: string;
  preview: string;
  date: string;
  isRead: boolean;
  isStarred: boolean;
  hasAttachment: boolean;
  campaign?: string;
}

export default function MaggieInboxPage() {
  const [activeTab, setActiveTab] = useState<Tab>("inbox");
  const [selectedEmail, setSelectedEmail] = useState<EmailPreview | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const tabs: { key: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: "inbox", label: "Inbox", icon: Inbox },
    { key: "sent", label: "Sent", icon: Send },
    { key: "drafts", label: "Drafts", icon: FileEdit },
    { key: "trash", label: "Trash", icon: Trash2 },
  ];

  // Placeholder - will be populated from Gmail API
  const emails: EmailPreview[] = [];

  return (
    <div className="max-w-7xl mx-auto h-[calc(100vh-3rem)]">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-lg font-medium text-gray-900">Maggie Inbox</h1>
          <p className="text-xs text-gray-400">
            Campaign emails only &mdash; personal emails are never accessible
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="p-2 rounded-md border border-gray-200 hover:bg-gray-50 transition-colors">
            <RefreshCw className="w-4 h-4 text-gray-400" />
          </button>
          <button className="bg-black text-white text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-gray-900 transition-colors flex items-center gap-2">
            <FileEdit className="w-3.5 h-3.5" />
            Compose
          </button>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="bg-white rounded-md border border-gray-100 overflow-hidden h-[calc(100%-4rem)]">
        <div className="flex items-center justify-between border-b border-gray-100 px-4">
          <div className="flex">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                    activeTab === tab.key
                      ? "border-black text-gray-900"
                      : "border-transparent text-gray-400 hover:text-gray-600"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campaign emails..."
              className="pl-9 pr-3 py-1.5 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black focus:border-transparent w-60 placeholder:text-gray-300"
            />
          </div>
        </div>

        {/* Email List + Preview */}
        <div className="flex h-[calc(100%-2.75rem)]">
          {/* Email List */}
          <div className="w-96 border-r border-gray-100 overflow-y-auto">
            {emails.length === 0 ? (
              <div className="text-center py-16 px-6">
                <Inbox className="w-6 h-6 mx-auto mb-3 text-gray-200" />
                <p className="text-[13px] text-gray-400">No campaign emails yet</p>
                <p className="text-xs text-gray-300 mt-1">
                  Emails from your campaigns will appear here.
                </p>
              </div>
            ) : (
              emails.map((email) => (
                <button
                  key={email.id}
                  onClick={() => setSelectedEmail(email)}
                  className={`w-full text-left px-4 py-3 border-b border-gray-100 hover:bg-gray-50 transition-colors ${
                    selectedEmail?.id === email.id ? "bg-gray-50" : ""
                  } ${!email.isRead ? "bg-gray-50/60" : ""}`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className={`text-[13px] text-gray-900 ${!email.isRead ? "font-semibold" : "font-medium"}`}>
                      {email.from}
                    </span>
                    <span className="text-xs text-gray-400">{email.date}</span>
                  </div>
                  <p className={`text-[13px] text-gray-700 ${!email.isRead ? "font-medium" : ""} truncate`}>
                    {email.subject}
                  </p>
                  <p className="text-xs text-gray-400 truncate mt-0.5">{email.preview}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    {email.campaign && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-500">
                        {email.campaign}
                      </span>
                    )}
                    {email.isStarred && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                    {email.hasAttachment && <Paperclip className="w-3 h-3 text-gray-400" />}
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Email Preview */}
          <div className="flex-1 overflow-y-auto">
            {selectedEmail ? (
              <div className="p-4">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-medium text-gray-900">{selectedEmail.subject}</h2>
                  <div className="flex items-center gap-0.5">
                    <button className="p-1.5 rounded-md hover:bg-gray-50 transition-colors" title="Reply">
                      <Reply className="w-4 h-4 text-gray-400" />
                    </button>
                    <button className="p-1.5 rounded-md hover:bg-gray-50 transition-colors" title="Archive">
                      <Archive className="w-4 h-4 text-gray-400" />
                    </button>
                    <button className="p-1.5 rounded-md hover:bg-gray-50 transition-colors" title="Delete">
                      <Trash2 className="w-4 h-4 text-gray-400" />
                    </button>
                    <button className="p-1.5 rounded-md hover:bg-gray-50 transition-colors" title="More">
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-gray-400">
                  From: {selectedEmail.from} &bull; To: {selectedEmail.to} &bull;{" "}
                  {selectedEmail.date}
                </div>
                <div className="mt-6 text-[13px] text-gray-700 leading-relaxed">
                  {selectedEmail.preview}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <Mail className="w-6 h-6 mx-auto mb-2 text-gray-200" />
                  <p className="text-[13px] text-gray-400">Select an email to read</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
