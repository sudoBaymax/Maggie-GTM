"use client";

import { useState } from "react";
import { RefreshCw, Loader2, Zap } from "lucide-react";

export default function CommandCenterPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastFetched, setLastFetched] = useState<string | null>(null);

  const fetchAnalysis = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/command-center");
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = { error: `Server error (${res.status}): ${text.slice(0, 150)}` };
      }
      setData(json);
      setLastFetched(new Date().toLocaleTimeString());
    } catch (err) {
      setData({ error: err instanceof Error ? err.message : "Failed to load" });
    } finally {
      setLoading(false);
    }
  };

  const analysis = data?.analysis as string | null;
  const analysisError = data?.analysisError as string | null;
  const errors = data?.errors as string[] | null;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-medium text-gray-900">Command Center</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {lastFetched
              ? `Last updated ${lastFetched}`
              : "AI-powered daily briefing from your live data"}
          </p>
        </div>
        <button
          onClick={fetchAnalysis}
          disabled={loading}
          className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          {loading ? "Analyzing..." : "Get Briefing"}
        </button>
      </div>

      {!data && !loading && (
        <div className="text-center py-20">
          <Zap className="w-8 h-8 mx-auto mb-3 text-gray-200" />
          <p className="text-[13px] text-gray-400 mb-1">
            Click &ldquo;Get Briefing&rdquo; to pull live data from Instantly + HubSpot
          </p>
          <p className="text-xs text-gray-300">
            Claude analyzes your stats, identifies what&apos;s working and what&apos;s broken,
            and builds a daily + weekly action plan
          </p>
        </div>
      )}

      {loading && (
        <div className="text-center py-20">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-gray-400" />
          <p className="text-[13px] text-gray-500">
            Fetching live data and running AI analysis...
          </p>
          <p className="text-xs text-gray-300 mt-1">This takes 10-20 seconds</p>
        </div>
      )}

      {errors && errors.length > 0 && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-100 rounded-md">
          <p className="text-xs font-medium text-amber-700 mb-1">Data gaps:</p>
          {errors.map((e, i) => (
            <p key={i} className="text-xs text-amber-600">{e}</p>
          ))}
        </div>
      )}

      {analysisError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-md">
          <p className="text-[13px] text-red-700">{analysisError}</p>
        </div>
      )}

      {analysis && (
        <div className="prose prose-sm max-w-none">
          <div className="space-y-6">
            {analysis.split(/(?=###\s)/).map((section, i) => {
              if (!section.trim()) return null;
              const lines = section.trim().split("\n");
              const title = lines[0]?.replace(/^###\s*/, "").trim();
              const body = lines.slice(1).join("\n").trim();

              const isToday = title?.includes("TODAY");
              const isWeakness = title?.includes("WEAKNESS");
              const isStrength = title?.includes("STRENGTH");

              return (
                <div
                  key={i}
                  className={`p-4 rounded-md border ${
                    isToday
                      ? "border-black bg-gray-50"
                      : isWeakness
                      ? "border-red-100 bg-red-50/30"
                      : isStrength
                      ? "border-emerald-100 bg-emerald-50/30"
                      : "border-gray-100"
                  }`}
                >
                  <h3
                    className={`text-sm font-medium mb-2 ${
                      isToday
                        ? "text-black"
                        : isWeakness
                        ? "text-red-800"
                        : isStrength
                        ? "text-emerald-800"
                        : "text-gray-900"
                    }`}
                  >
                    {title}
                  </h3>
                  <div className="text-[13px] text-gray-700 leading-relaxed whitespace-pre-line">
                    {body}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {data && !analysis && !analysisError && !loading && (
        <div className="border border-gray-100 rounded-md p-4">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Raw Data (no AI analysis)</h3>
          <pre className="text-[10px] text-gray-500 font-mono overflow-x-auto max-h-96">
            {JSON.stringify(data, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
