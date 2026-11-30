"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Mail,
  ChevronDown,
  ChevronRight,
  Loader2,
  AlertCircle,
  RefreshCw,
  Send,
  ArrowLeft,
  User,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types — mirrors API responses, never imports server modules
// ---------------------------------------------------------------------------

interface InboxEmail {
  id: string;
  timestamp_created?: string | null;
  timestamp_email?: string | null;
  subject?: string | null;
  from_address_email?: string | null;
  to_address_email_list?: unknown;
  body?: { text?: string | null; html?: string | null } | null;
  campaign_id?: string | null;
  lead?: string | null;
  eaccount?: string | null;
  ue_type?: number | null;
  thread_id?: string | null;
  i_status?: number | null;
}

interface InboxResponse {
  emails: InboxEmail[];
  nextCursor: string | null;
  fetchedAt: string;
}

interface ThreadResponse {
  emails: InboxEmail[];
  fetchedAt: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);

  if (diffHours < 24) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (diffHours < 24 * 7) {
    return d.toLocaleDateString([], { weekday: "short", hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/** Extract plain text preview from an email, truncated. */
function previewText(email: InboxEmail, maxLen = 100): string {
  const text = email.body?.text ?? "";
  if (text.length > maxLen) return text.slice(0, maxLen) + "...";
  return text || "(no text preview)";
}

/**
 * Safely render email body as plain text.
 * Reply bodies are UNTRUSTED TEXT from prospects (CLAUDE.md 4.6).
 * We render as plain text to avoid XSS — no dangerouslySetInnerHTML.
 */
function safeBodyText(email: InboxEmail): string {
  return email.body?.text ?? email.body?.html?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() ?? "";
}

// ---------------------------------------------------------------------------
// Reply composer
// ---------------------------------------------------------------------------

function ReplyComposer({
  replyToId,
  eaccount,
  recipientEmail,
  originalSubject,
  userEmail,
  onSent,
}: {
  replyToId: string;
  eaccount: string;
  recipientEmail: string;
  originalSubject: string;
  userEmail: string;
  onSent: () => void;
}) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const subject = originalSubject.startsWith("Re: ")
    ? originalSubject
    : `Re: ${originalSubject}`;

  async function handleSend() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/email/inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          replyToUuid: replyToId,
          eaccount,
          body: body.trim(),
          subject,
          recipientEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to send reply");
        return;
      }
      setSuccess(true);
      setBody("");
      setShowConfirm(false);
      // Refresh thread after a short delay so the new message appears
      setTimeout(() => onSent(), 500);
    } catch {
      setError("Network error sending reply");
    } finally {
      setSending(false);
    }
  }

  if (success) {
    return (
      <div className="mt-4 p-3 border border-emerald-200 rounded-md bg-emerald-50">
        <p className="text-[13px] text-emerald-700">Reply sent successfully.</p>
      </div>
    );
  }

  return (
    <div className="mt-4 border border-gray-200 rounded-md bg-white">
      <div className="p-3 border-b border-gray-100">
        <p className="text-[11px] text-gray-400">
          Sending as: <span className="text-gray-600 font-medium">{eaccount}</span>
        </p>
        <p className="text-[11px] text-gray-400">
          Drafted by: <span className="text-gray-600">{userEmail}</span>
        </p>
        <p className="text-[11px] text-gray-400">
          CC: <span className="text-gray-600">founders@magnihq.com, jerry.zhu@magnihq.com</span> (auto)
        </p>
      </div>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write your reply..."
        className="w-full min-h-[100px] px-3 py-2 text-[13px] text-gray-700 placeholder-gray-300 resize-y focus:outline-none border-none"
        maxLength={50000}
        disabled={sending}
      />

      {error && (
        <div className="px-3 pb-2">
          <p className="text-[11px] text-red-600">{error}</p>
        </div>
      )}

      <div className="flex items-center justify-between p-3 border-t border-gray-100">
        <span className="text-[10px] text-gray-300">
          {body.length.toLocaleString()} / 50,000
        </span>
        <button
          onClick={() => setShowConfirm(true)}
          disabled={!body.trim() || sending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <Send className="w-3 h-3" />
          Send Reply
        </button>
      </div>

      {/* Confirmation dialog — mandatory per CLAUDE.md rule 5 */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-md border border-gray-200 max-w-md w-full p-5">
            <h3 className="text-[14px] font-medium text-gray-900 mb-3">
              Confirm reply
            </h3>
            <div className="text-[13px] text-gray-600 space-y-1 mb-4">
              <p>
                Send this reply to <span className="font-medium">{recipientEmail}</span>
              </p>
              <p>
                From <span className="font-medium">{eaccount}</span>
              </p>
              <p>
                CC: <span className="font-medium">founders@magnihq.com, jerry.zhu@magnihq.com</span>
              </p>
              <p className="text-[11px] text-gray-400 mt-2">
                Drafted by: {userEmail}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setShowConfirm(false)}
                disabled={sending}
                className="px-3 py-1.5 text-[12px] text-gray-500 hover:text-gray-700 rounded-md hover:bg-gray-100 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSend}
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-60 transition-colors"
              >
                {sending ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-3 h-3" />
                    Confirm Send
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Thread view
// ---------------------------------------------------------------------------

function ThreadView({
  threadId,
  initialEmail,
  userEmail,
  onBack,
}: {
  threadId: string;
  initialEmail: InboxEmail;
  userEmail: string;
  onBack: () => void;
}) {
  const [emails, setEmails] = useState<InboxEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchThread = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/email/inbox/thread?thread_id=${encodeURIComponent(threadId)}`);
      const json: ThreadResponse = await res.json();
      if (!res.ok) {
        setError((json as unknown as { error: string }).error ?? "Failed to load thread");
        return;
      }
      setEmails(json.emails);
    } catch {
      setError("Network error loading thread");
    } finally {
      setLoading(false);
    }
  }, [threadId]);

  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    fetchThread();
  }, [fetchThread]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // The latest received email from the prospect (to reply to)
  const latestReceivedEmail = [...emails]
    .reverse()
    .find((e) => e.from_address_email !== initialEmail.eaccount);
  const replyTarget = latestReceivedEmail ?? initialEmail;

  return (
    <div>
      {/* Back button + subject header */}
      <div className="flex items-center gap-2 mb-3">
        <button
          onClick={onBack}
          className="p-1 text-gray-400 hover:text-gray-600 rounded hover:bg-gray-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h3 className="text-[13px] font-medium text-gray-900 truncate">
          {initialEmail.subject ?? "(no subject)"}
        </h3>
      </div>

      {/* Loading */}
      {loading && (
        <div className="text-center py-8">
          <Loader2 className="w-4 h-4 mx-auto mb-2 text-gray-300 animate-spin" />
          <p className="text-[11px] text-gray-400">Loading thread...</p>
        </div>
      )}

      {/* Error */}
      {error && !loading && (
        <div className="text-center py-6">
          <AlertCircle className="w-4 h-4 mx-auto mb-2 text-red-300" />
          <p className="text-[12px] text-red-500 mb-2">{error}</p>
          <button
            onClick={fetchThread}
            className="text-[11px] text-gray-500 hover:text-gray-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Thread emails */}
      {!loading && !error && (
        <div className="space-y-2">
          {emails.map((email) => {
            const isSentByUs = email.from_address_email === initialEmail.eaccount;
            return (
              <div
                key={email.id}
                className={`p-3 rounded-md border ${
                  isSentByUs
                    ? "border-blue-100 bg-blue-50/50"
                    : "border-gray-100 bg-white"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5">
                    <User className="w-3 h-3 text-gray-400" />
                    <span className="text-[12px] font-medium text-gray-700">
                      {email.from_address_email ?? "unknown"}
                    </span>
                    {isSentByUs && (
                      <span className="text-[9px] px-1 py-0.5 bg-blue-100 text-blue-600 rounded">
                        sent
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-gray-400">
                    {formatTimestamp(email.timestamp_email ?? email.timestamp_created)}
                  </span>
                </div>
                {/* Render body as plain text — untrusted content (CLAUDE.md 4.6) */}
                <p className="text-[12px] text-gray-600 whitespace-pre-wrap leading-relaxed mt-1">
                  {safeBodyText(email)}
                </p>
              </div>
            );
          })}

          {/* Reply composer */}
          {replyTarget.id && initialEmail.eaccount && (
            <ReplyComposer
              replyToId={replyTarget.id}
              eaccount={initialEmail.eaccount}
              recipientEmail={replyTarget.from_address_email ?? initialEmail.lead ?? ""}
              originalSubject={initialEmail.subject ?? ""}
              userEmail={userEmail}
              onSent={fetchThread}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main InboxPanel
// ---------------------------------------------------------------------------

export default function InboxPanel({ userEmail }: { userEmail: string }) {
  const [emails, setEmails] = useState<InboxEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  // Thread view state
  const [selectedEmail, setSelectedEmail] = useState<InboxEmail | null>(null);

  // Collapsible
  const [collapsed, setCollapsed] = useState(false);

  const fetchInbox = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/email/inbox");
      const json: InboxResponse = await res.json();
      if (!res.ok) {
        setError((json as unknown as { error: string }).error ?? "Failed to load inbox");
        return;
      }
      setEmails(json.emails);
      setFetchedAt(json.fetchedAt);
    } catch {
      setError("Network error loading inbox");
    } finally {
      setLoading(false);
    }
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect -- mount-time data fetch */
  useEffect(() => {
    fetchInbox();
  }, [fetchInbox]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <section className="border border-gray-200 rounded-lg bg-white mb-4">
      {/* Header */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors rounded-t-lg"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <Mail className="w-4 h-4 text-gray-400" />
          Replies to answer
          {!loading && emails.length > 0 && (
            <span className="text-[11px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded-full">
              {emails.length}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2">
          {fetchedAt && !collapsed && (
            <span className="text-[10px] text-gray-300">
              {new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          {!collapsed && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                fetchInbox();
              }}
              className="p-1 text-gray-300 hover:text-gray-500 rounded"
              title="Refresh"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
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
          {/* Loading */}
          {loading && (
            <div className="text-center py-8">
              <Loader2 className="w-4 h-4 mx-auto mb-2 text-gray-300 animate-spin" />
              <p className="text-[11px] text-gray-400">Loading replies...</p>
            </div>
          )}

          {/* Error */}
          {error && !loading && (
            <div className="text-center py-6">
              <AlertCircle className="w-4 h-4 mx-auto mb-2 text-red-300" />
              <p className="text-[12px] text-red-500 mb-2">{error}</p>
              <button
                onClick={fetchInbox}
                className="text-[11px] text-gray-500 hover:text-gray-700 inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Retry
              </button>
            </div>
          )}

          {/* Empty state */}
          {!loading && !error && emails.length === 0 && (
            <div className="text-center py-8">
              <Mail className="w-5 h-5 mx-auto mb-2 text-gray-200" />
              <p className="text-[12px] text-gray-400">No replies yet</p>
            </div>
          )}

          {/* Thread detail view */}
          {!loading && !error && selectedEmail && (
            <ThreadView
              threadId={selectedEmail.thread_id ?? selectedEmail.id}
              initialEmail={selectedEmail}
              userEmail={userEmail}
              onBack={() => setSelectedEmail(null)}
            />
          )}

          {/* Reply list */}
          {!loading && !error && !selectedEmail && emails.length > 0 && (
            <div className="space-y-1">
              {emails.map((email) => (
                <button
                  key={email.id}
                  onClick={() => setSelectedEmail(email)}
                  className="w-full text-left p-3 rounded-md border border-gray-100 hover:border-gray-200 hover:bg-gray-50 transition-colors"
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[12px] font-medium text-gray-800 truncate max-w-[60%]">
                      {email.from_address_email ?? "unknown sender"}
                    </span>
                    <span className="text-[10px] text-gray-400 shrink-0 ml-2">
                      {formatTimestamp(email.timestamp_email ?? email.timestamp_created)}
                    </span>
                  </div>
                  <p className="text-[12px] text-gray-700 truncate">
                    {email.subject ?? "(no subject)"}
                  </p>
                  <p className="text-[11px] text-gray-400 truncate mt-0.5">
                    {previewText(email)}
                  </p>
                  {email.eaccount && (
                    <p className="text-[10px] text-gray-300 mt-1">
                      via {email.eaccount}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
