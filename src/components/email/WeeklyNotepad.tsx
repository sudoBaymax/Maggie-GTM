"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { ChevronDown, ChevronRight, StickyNote } from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WeeklyNote {
  id?: string;
  weekStart: string;
  body: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

interface NotesResponse {
  current: WeeklyNote;
  previous: WeeklyNote[];
}

type SaveStatus = "idle" | "saving" | "saved" | "error";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatWeekLabel(weekStartISO: string): string {
  const d = new Date(weekStartISO);
  // Format as "Mon DD" using UTC to avoid timezone shift on the date-only value
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function WeeklyNotepad() {
  const [data, setData] = useState<NotesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [body, setBody] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [lastSaved, setLastSaved] = useState<{ by: string | null; at: string | null }>({
    by: null,
    at: null,
  });

  const [collapsed, setCollapsed] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track the latest body value for the save closure
  const bodyRef = useRef(body);
  bodyRef.current = body;

  // ----- Fetch -----
  useEffect(() => {
    let cancelled = false;
    async function fetchNotes() {
      setLoading(true);
      setFetchError(null);
      try {
        const res = await fetch("/api/email/notes");
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || `Failed to load notes (${res.status})`);
        }
        const json: NotesResponse = await res.json();
        if (!cancelled) {
          setData(json);
          setBody(json.current.body);
          setLastSaved({
            by: json.current.updatedBy,
            at: json.current.updatedAt,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setFetchError(err instanceof Error ? err.message : "Failed to load notes");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchNotes();
    return () => {
      cancelled = true;
    };
  }, []);

  // ----- Save (debounced) -----
  const save = useCallback(async () => {
    setSaveStatus("saving");
    try {
      const res = await fetch("/api/email/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: bodyRef.current }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Save failed (${res.status})`);
      }
      const saved: WeeklyNote = await res.json();
      setSaveStatus("saved");
      setLastSaved({ by: saved.updatedBy, at: saved.updatedAt });
    } catch {
      setSaveStatus("error");
    }
  }, []);

  function handleChange(newBody: string) {
    setBody(newBody);
    setSaveStatus("idle");
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      save();
    }, 1000);
  }

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // ----- Render -----

  return (
    <section className="border border-gray-200 rounded-lg bg-white">
      {/* Header (always visible) */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors rounded-t-lg"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <StickyNote className="w-4 h-4 text-gray-400" />
          Notepad
        </span>
        <span className="flex items-center gap-2">
          {/* Save status badge */}
          {!collapsed && (
            <span
              className={`text-[11px] ${
                saveStatus === "saving"
                  ? "text-amber-500"
                  : saveStatus === "saved"
                  ? "text-green-600"
                  : saveStatus === "error"
                  ? "text-red-500"
                  : "text-gray-300"
              }`}
            >
              {saveStatus === "saving"
                ? "Saving..."
                : saveStatus === "saved"
                ? "Saved"
                : saveStatus === "error"
                ? "Save failed"
                : ""}
            </span>
          )}
          {collapsed ? (
            <ChevronRight className="w-4 h-4 text-gray-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gray-400" />
          )}
        </span>
      </button>

      {!collapsed && (
        <div className="px-4 pb-4">
          {/* Loading state */}
          {loading && (
            <div className="py-6 text-center text-xs text-gray-400">
              Loading notes...
            </div>
          )}

          {/* Error state */}
          {fetchError && !loading && (
            <div className="py-4 text-center text-xs text-red-500">
              {fetchError}
            </div>
          )}

          {/* Editor */}
          {!loading && !fetchError && (
            <>
              <textarea
                value={body}
                onChange={(e) => handleChange(e.target.value)}
                placeholder="Weekly notes..."
                className="w-full min-h-[120px] border border-gray-200 rounded-md px-3 py-2 text-sm text-gray-700 placeholder-gray-300 resize-y focus:outline-none focus:ring-1 focus:ring-gray-300 focus:border-gray-300"
                maxLength={10000}
              />

              {/* Meta line */}
              <div className="mt-1 flex items-center justify-between text-[11px] text-gray-400">
                <span>
                  Week of{" "}
                  {data?.current.weekStart
                    ? formatWeekLabel(data.current.weekStart)
                    : "..."}
                </span>
                {lastSaved.at && lastSaved.by && (
                  <span>
                    {lastSaved.by} {formatRelativeTime(lastSaved.at)}
                  </span>
                )}
              </div>

              {/* Previous weeks */}
              {data?.previous && data.previous.length > 0 && (
                <div className="mt-3 border-t border-gray-100 pt-3">
                  <button
                    onClick={() => setHistoryOpen(!historyOpen)}
                    className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    {historyOpen ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                    Previous weeks ({data.previous.length})
                  </button>

                  {historyOpen && (
                    <div className="mt-2 space-y-3">
                      {data.previous.map((note) => (
                        <div
                          key={note.weekStart}
                          className="border border-gray-100 rounded-md p-3"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-medium text-gray-500">
                              Week of {formatWeekLabel(note.weekStart)}
                            </span>
                            {note.updatedBy && note.updatedAt && (
                              <span className="text-[10px] text-gray-400">
                                {note.updatedBy}{" "}
                                {formatRelativeTime(note.updatedAt)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-600 whitespace-pre-wrap">
                            {note.body || (
                              <span className="text-gray-300 italic">
                                No notes
                              </span>
                            )}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
