"use client";

import { useState } from "react";
import { Loader2, Zap } from "lucide-react";

export default function CommandCenterPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [lastFetched, setLastFetched] = useState<string | null>(null);

  const fetchBriefing = async () => {
    setLoadingData(true);
    setLoadingAnalysis(false);
    setAnalysis(null);
    setAnalysisError(null);
    setData(null);

    // Phase 1: fetch raw data (fast — no Claude call)
    let rawData: Record<string, unknown> | null = null;
    try {
      const res = await fetch("/api/command-center");
      const text = await res.text();
      try {
        rawData = JSON.parse(text);
      } catch {
        rawData = { error: `Server error (${res.status}): ${text.slice(0, 150)}` };
      }
      setData(rawData);
      setLastFetched(new Date().toLocaleTimeString());
    } catch (err) {
      setData({ error: err instanceof Error ? err.message : "Failed to load" });
      setLoadingData(false);
      return;
    }
    setLoadingData(false);

    // Phase 2: stream Claude analysis (SSE keeps the connection alive)
    if (rawData && !rawData.error) {
      setLoadingAnalysis(true);
      try {
        const res = await fetch("/api/command-center/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(rawData),
        });

        // If we got JSON back, it's an error response (not a stream)
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const json = await res.json();
          if (json.analysisError) setAnalysisError(json.analysisError);
          setLoadingAnalysis(false);
          return;
        }

        // Read the SSE stream and extract text deltas
        const reader = res.body?.getReader();
        if (!reader) { setAnalysisError("No stream"); setLoadingAnalysis(false); return; }

        const decoder = new TextDecoder();
        let fullText = "";
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // Parse SSE events from the buffer
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (payload === "[DONE]") continue;
            try {
              const evt = JSON.parse(payload);
              if (evt.type === "content_block_delta" && evt.delta?.text) {
                fullText += evt.delta.text;
                setAnalysis(fullText);
              }
            } catch { /* skip non-JSON lines */ }
          }
        }
        if (!fullText) setAnalysisError("No analysis returned");
      } catch (err) {
        setAnalysisError(err instanceof Error ? err.message : "Analysis failed");
      }
      setLoadingAnalysis(false);
    }
  };

  const loading = loadingData || loadingAnalysis;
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
          onClick={fetchBriefing}
          disabled={loading}
          className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          {loadingData ? "Fetching data..." : loadingAnalysis ? "Analyzing..." : "Get Briefing"}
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

      {loadingData && (
        <div className="text-center py-20">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-gray-400" />
          <p className="text-[13px] text-gray-500">Fetching live data...</p>
          <p className="text-xs text-gray-300 mt-1">Pulling from Instantly + HubSpot</p>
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

      {loadingAnalysis && !analysis && (
        <div className="mb-4 p-3 bg-gray-50 border border-gray-100 rounded-md text-center">
          <Loader2 className="w-4 h-4 animate-spin mx-auto mb-2 text-gray-400" />
          <p className="text-[13px] text-gray-500">Running AI analysis...</p>
          <p className="text-xs text-gray-300 mt-0.5">This takes 5-15 seconds</p>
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

      {data && !analysis && !loadingAnalysis && !loadingData && (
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
