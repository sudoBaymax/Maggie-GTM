"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Check,
  X,
  Loader2,
  Film,
  ChevronDown,
} from "lucide-react";

interface LeadVideo {
  id: string;
  status: string;
  outputUrl: string | null;
  sttCheckPassed: boolean | null;
  sttCheckResult: string | null;
  errorMessage: string | null;
  reviewedAt: string | null;
  createdAt: string;
  lead: {
    firstName: string | null;
    lastName: string | null;
    company: string | null;
    email: string;
  };
  template: {
    name: string;
  };
}

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "NEEDS_REVIEW", label: "Needs review" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "QUEUED", label: "Queued" },
  { value: "GENERATING_AUDIO", label: "Generating" },
  { value: "LIP_SYNCING", label: "Lip syncing" },
  { value: "CHECKING", label: "Checking" },
  { value: "SENT", label: "Sent" },
  { value: "FAILED", label: "Failed" },
];

export default function VideosPage() {
  const [videos, setVideos] = useState<LeadVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("NEEDS_REVIEW");
  const [playbackRate, setPlaybackRate] = useState(1);
  const [acting, setActing] = useState<string | null>(null);

  const fetchVideos = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      params.set("limit", "100");
      const res = await fetch(`/api/videos?${params}`);
      const data = await res.json();
      setVideos(data.videos || []);
    } catch (err) {
      console.error("Failed to fetch videos:", err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount is intentional
  useEffect(() => { fetchVideos(); }, [fetchVideos]);

  const handleAction = async (id: string, action: "approve" | "reject") => {
    setActing(id);
    try {
      await fetch(`/api/videos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      fetchVideos();
    } catch (err) {
      console.error("Action failed:", err);
    } finally {
      setActing(null);
    }
  };

  const reviewCount = videos.filter((v) => v.status === "NEEDS_REVIEW").length;

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-medium text-gray-900">Videos</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {reviewCount > 0
              ? `${reviewCount} video${reviewCount !== 1 ? "s" : ""} to review`
              : "No videos pending review"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Playback speed */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-gray-400">Speed</span>
            {[1, 1.5, 2].map((rate) => (
              <button
                key={rate}
                onClick={() => setPlaybackRate(rate)}
                className={`px-2 py-1 text-[11px] rounded-md transition-colors ${
                  playbackRate === rate
                    ? "bg-black text-white"
                    : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          {/* Status filter */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black bg-white"
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Video grid */}
      {loading ? (
        <div className="text-center py-16">
          <Loader2 className="w-5 h-5 animate-spin mx-auto text-gray-300" />
        </div>
      ) : videos.length === 0 ? (
        <div className="text-center py-16">
          <Film className="w-6 h-6 mx-auto mb-2 text-gray-200" />
          <p className="text-[13px] text-gray-400">
            {statusFilter
              ? `No videos with status "${statusFilter.toLowerCase().replace("_", " ")}"`
              : "No videos generated yet"}
          </p>
          <p className="text-xs text-gray-300 mt-1">
            Go to Campaigns to generate personalized videos for your leads
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {videos.map((video) => (
            <div
              key={video.id}
              className="border border-gray-100 rounded-md overflow-hidden bg-white"
            >
              {/* Video player or placeholder */}
              <div className="aspect-video bg-gray-950 relative">
                {video.outputUrl ? (
                  <video
                    src={video.outputUrl}
                    className="w-full h-full object-cover"
                    controls
                    playsInline
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    ref={(el: any) => {
                      if (el) el.playbackRate = playbackRate;
                    }}
                  />
                ) : (
                  <div className="flex items-center justify-center h-full">
                    {video.status === "FAILED" ? (
                      <X className="w-5 h-5 text-red-400" />
                    ) : (
                      <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
                    )}
                  </div>
                )}

                {/* Status badge overlay */}
                <div className="absolute top-2 right-2">
                  <span
                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                      video.status === "NEEDS_REVIEW"
                        ? "bg-amber-100 text-amber-700"
                        : video.status === "APPROVED"
                        ? "bg-emerald-100 text-emerald-700"
                        : video.status === "REJECTED"
                        ? "bg-red-100 text-red-700"
                        : video.status === "SENT"
                        ? "bg-blue-100 text-blue-700"
                        : video.status === "FAILED"
                        ? "bg-red-100 text-red-700"
                        : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {video.status.replace("_", " ").toLowerCase()}
                  </span>
                </div>
              </div>

              {/* Info */}
              <div className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[13px] font-medium text-gray-900 truncate">
                    {[video.lead.firstName, video.lead.lastName]
                      .filter(Boolean)
                      .join(" ") || video.lead.email}
                  </p>
                  {video.sttCheckPassed !== null && (
                    <span
                      className={`text-[10px] ${
                        video.sttCheckPassed
                          ? "text-emerald-500"
                          : "text-red-400"
                      }`}
                    >
                      {video.sttCheckPassed ? "STT pass" : "STT fail"}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-400 truncate">
                  {video.lead.company || "No company"} &middot;{" "}
                  {video.template.name}
                </p>
                {video.errorMessage && (
                  <p className="text-[10px] text-red-400 mt-1 truncate">
                    {video.errorMessage}
                  </p>
                )}

                {/* Actions */}
                {video.status === "NEEDS_REVIEW" && (
                  <div className="flex items-center gap-2 mt-3">
                    <button
                      onClick={() => handleAction(video.id, "approve")}
                      disabled={acting === video.id}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 text-[12px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50 transition-colors"
                    >
                      {acting === video.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" />
                      )}
                      Approve
                    </button>
                    <button
                      onClick={() => handleAction(video.id, "reject")}
                      disabled={acting === video.id}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 text-[12px] font-medium border border-gray-200 text-gray-500 rounded-md hover:bg-gray-50 disabled:opacity-50 transition-colors"
                    >
                      <X className="w-3 h-3" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
