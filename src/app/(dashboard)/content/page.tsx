"use client";

import { useState } from "react";
import {
  FileText,
  Plus,
  Pencil,
  Eye,
  Trash2,
  Search,
  BookOpen,
  Building2,
  PhoneCall,
  Clock,
  User,
} from "lucide-react";

type ContentTab = "all" | "blog" | "company" | "meeting";
type ContentType = "blog" | "company" | "meeting";
type ContentStatus = "draft" | "published" | "archived";

interface ContentItem {
  id: string;
  title: string;
  type: ContentType;
  status: ContentStatus;
  author: string;
  date: string;
  preview: string;
}

const tabs: { key: ContentTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "all",     label: "All",              icon: FileText },
  { key: "blog",    label: "Blog Posts",       icon: BookOpen },
  { key: "company", label: "Company Updates",  icon: Building2 },
  { key: "meeting", label: "Meeting Attempts", icon: PhoneCall },
];

const typeLabels: Record<ContentType, string> = {
  blog: "Blog Post",
  company: "Company Update",
  meeting: "Meeting Attempt",
};

const typeStyles: Record<ContentType, string> = {
  blog:    "bg-gray-100 text-gray-600",
  company: "bg-gray-100 text-gray-600",
  meeting: "bg-gray-100 text-gray-600",
};

const statusStyles: Record<ContentStatus, string> = {
  draft:     "bg-gray-100 text-gray-500",
  published: "bg-gray-900 text-white",
  archived:  "bg-gray-100 text-gray-400",
};

function ContentCard({ item }: { item: ContentItem }) {
  return (
    <div className="border border-gray-100 rounded-md p-4 group">
      <div className="flex items-center gap-2 mb-3">
        <span
          className={`text-xs font-medium px-2 py-0.5 rounded-md ${typeStyles[item.type]}`}
        >
          {typeLabels[item.type]}
        </span>
        <span
          className={`text-xs font-medium px-2 py-0.5 rounded-md capitalize ${statusStyles[item.status]}`}
        >
          {item.status}
        </span>
      </div>

      <h3 className="text-[13px] font-medium text-gray-900 mb-1.5 line-clamp-2">
        {item.title}
      </h3>

      <p className="text-xs text-gray-400 line-clamp-3 mb-3 leading-relaxed">
        {item.preview}
      </p>

      <div className="flex items-center gap-3 text-xs text-gray-400 mb-3">
        <div className="flex items-center gap-1">
          <User className="w-3 h-3" />
          {item.author}
        </div>
        <div className="flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {item.date}
        </div>
      </div>

      <div className="flex items-center gap-1 pt-3 border-t border-gray-100 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-colors"
          title="Edit"
        >
          <Pencil className="w-3 h-3" />
          Edit
        </button>
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-colors"
          title="Preview"
        >
          <Eye className="w-3 h-3" />
          Preview
        </button>
        <button
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors ml-auto"
          title="Delete"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

export default function ContentPage() {
  const [activeTab, setActiveTab] = useState<ContentTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Placeholder - will be populated from API
  const contentItems: ContentItem[] = [];

  const filteredItems =
    activeTab === "all"
      ? contentItems
      : contentItems.filter((item) => item.type === activeTab);

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-sm font-medium text-gray-900">Content Manager</h1>
          <p className="text-xs text-gray-400 mt-1">
            Create and manage blog posts, updates, and meeting notes
          </p>
        </div>
        <button className="bg-[#c1ff72] text-black text-[13px] font-medium rounded-md px-3 py-1.5 hover:brightness-95 transition-all flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" />
          New Post
        </button>
      </div>

      {/* Tabs + Search */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-0 border-b border-gray-100">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 transition-colors -mb-px ${
                  activeTab === tab.key
                    ? "border-black text-gray-900"
                    : "border-transparent text-gray-400 hover:text-gray-900"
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
            placeholder="Search content..."
            className="pl-8 pr-3 py-1.5 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black w-56 bg-white"
          />
        </div>
      </div>

      {/* Content Cards Grid */}
      {filteredItems.length === 0 ? (
        <div className="border border-gray-100 rounded-md p-12 text-center">
          <FileText className="w-8 h-8 mx-auto mb-3 text-gray-200" />
          <p className="text-[13px] text-gray-400 mb-1">
            {activeTab === "all"
              ? "No content yet"
              : activeTab === "blog"
              ? "No blog posts yet"
              : activeTab === "company"
              ? "No company updates yet"
              : "No meeting attempts yet"}
          </p>
          <p className="text-xs text-gray-300 max-w-sm mx-auto mb-5">
            {activeTab === "all"
              ? "Start creating content to support your outreach. Blog posts, company updates, and meeting notes all live here."
              : activeTab === "blog"
              ? "Write blog posts to share insights and attract prospects to your pipeline."
              : activeTab === "company"
              ? "Post company updates to keep your team and prospects informed."
              : "Log meeting attempts and notes to track your engagement efforts."}
          </p>
          <button className="bg-black text-white text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-gray-900 transition-colors inline-flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            Create Content
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredItems.map((item) => (
            <ContentCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
