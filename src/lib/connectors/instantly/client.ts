import { z } from "zod";
import {
  CampaignSchema,
  CampaignAnalyticsSchema,
  AccountSchema,
  DailyAnalyticsSchema,
  EmailSchema,
  LeadSchema,
  SendingStatusResponseSchema,
  ReceivedEmailSchema,
  CampaignStepAnalyticsSchema,
  AccountDailyAnalyticsSchema,
  WarmupAnalyticsResponseSchema,
  type Campaign,
  type CampaignAnalytics,
  type Account,
  type DailyAnalytics,
  type Email,
  type Lead,
  type SendingStatusResponse,
  type ReceivedEmail,
  type ReplyRequest,
  type CampaignStepAnalytics,
  type AccountDailyAnalytics,
  type WarmupAnalyticsResponse,
} from "./types";

/**
 * Instantly API v2 client.
 * Docs: https://developer.instantly.ai/api-reference
 * Auth: Bearer token in Authorization header.
 * Base: https://api.instantly.ai/api/v2
 */

const BASE = "https://api.instantly.ai/api/v2";
const TIMEOUT = 5000;

export class InstantlyApiError extends Error {
  constructor(public status: number, message: string) {
    super(`Instantly API ${status}: ${message}`);
    this.name = "InstantlyApiError";
  }
}

async function request<T>(
  apiKey: string,
  path: string,
  schema: z.ZodArray<z.ZodTypeAny>,
): Promise<T[]> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch {}
    throw new InstantlyApiError(res.status, msg);
  }

  const text = await res.text();
  if (!text || text.trim() === "") {
    return [] as T[];
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new InstantlyApiError(res.status, `Invalid JSON response: ${text.slice(0, 100)}`);
  }

  // Instantly wraps some responses in { items: [...] } or { data: [...] }
  const items = Array.isArray(json)
    ? json
    : Array.isArray((json as Record<string, unknown>)?.items)
    ? (json as Record<string, unknown>).items
    : Array.isArray((json as Record<string, unknown>)?.data)
    ? (json as Record<string, unknown>).data
    : [json];

  // Use safeParse so a schema mismatch on one item doesn't kill everything
  const result = schema.safeParse(items);
  if (result.success) return result.data as T[];

  // If array parse fails, try parsing items individually and keep what works
  const arr = items as unknown[];
  const singleSchema = schema.element;
  const parsed: T[] = [];
  for (const item of arr) {
    const r = singleSchema.safeParse(item);
    if (r.success) parsed.push(r.data as T);
  }
  return parsed;
}

/**
 * Paginate through an Instantly list endpoint using `next_starting_after`.
 * Cap at maxPages to avoid runaway loops (default 10 = 1000 items).
 */
async function requestPaginated<T>(
  apiKey: string,
  basePath: string,
  schema: z.ZodArray<z.ZodTypeAny>,
  maxPages = 10,
): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const sep = basePath.includes("?") ? "&" : "?";
    const path = cursor ? `${basePath}${sep}starting_after=${encodeURIComponent(cursor)}` : basePath;

    const res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      let msg = body.slice(0, 200);
      try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch {}
      throw new InstantlyApiError(res.status, msg);
    }

    const json = await res.json() as Record<string, unknown>;
    const items = Array.isArray(json)
      ? json
      : Array.isArray(json?.items) ? json.items
      : Array.isArray(json?.data) ? json.data
      : [json];

    const result = schema.safeParse(items);
    if (result.success) {
      all.push(...(result.data as T[]));
    } else {
      const singleSchema = schema.element;
      for (const item of items as unknown[]) {
        const r = singleSchema.safeParse(item);
        if (r.success) all.push(r.data as T);
      }
    }

    // Check for next page
    const nextCursor = json?.next_starting_after;
    if (typeof nextCursor !== "string" || !nextCursor) break;
    cursor = nextCursor;
  }

  return all;
}

export async function listCampaigns(apiKey: string): Promise<Campaign[]> {
  return requestPaginated(apiKey, "/campaigns?limit=100", z.array(CampaignSchema));
}

export async function getCampaignAnalytics(apiKey: string): Promise<CampaignAnalytics[]> {
  return request(apiKey, "/campaigns/analytics", z.array(CampaignAnalyticsSchema));
}

export async function listAccounts(apiKey: string): Promise<Account[]> {
  return requestPaginated(apiKey, "/accounts?limit=100", z.array(AccountSchema));
}

/**
 * GET /api/v2/campaigns/analytics/daily
 * Source: https://developer.instantly.ai/api-reference/campaign/get-daily-campaign-analytics
 * Supports start_date, end_date (YYYY-MM-DD), campaign_id filters.
 */
export async function getDailyCampaignAnalytics(
  apiKey: string,
  opts?: { start_date?: string; end_date?: string; campaign_id?: string }
): Promise<DailyAnalytics[]> {
  const params = new URLSearchParams();
  if (opts?.start_date) params.set("start_date", opts.start_date);
  if (opts?.end_date) params.set("end_date", opts.end_date);
  if (opts?.campaign_id) params.set("campaign_id", opts.campaign_id);
  const qs = params.toString();
  return request(apiKey, `/campaigns/analytics/daily${qs ? `?${qs}` : ""}`, z.array(DailyAnalyticsSchema));
}

export async function listEmails(
  apiKey: string,
  opts?: { limit?: number; ue_type?: number }
): Promise<Email[]> {
  const params = new URLSearchParams();
  params.set("limit", String(opts?.limit ?? 50));
  if (opts?.ue_type != null) params.set("ue_type", String(opts.ue_type));
  return request(apiKey, `/emails?${params}`, z.array(EmailSchema));
}

export async function listLeads(
  apiKey: string,
  campaignId: string
): Promise<Lead[]> {
  return request(apiKey, `/leads?campaign_id=${encodeURIComponent(campaignId)}&limit=100`, z.array(LeadSchema));
}

/**
 * GET /api/v2/campaigns/{id}/sending-status?with_ai_summary=true
 * Returns diagnostics and an AI-generated summary of a campaign's sending health.
 * Source: https://developer.instantly.ai/api-reference/campaign/get-campaign-sending-status
 * Verified: 2026-11-30
 */
export async function getCampaignSendingStatus(
  apiKey: string,
  campaignId: string,
): Promise<SendingStatusResponse> {
  const url = `${BASE}/campaigns/${encodeURIComponent(campaignId)}/sending-status?with_ai_summary=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch {}
    throw new InstantlyApiError(res.status, msg);
  }

  const text = await res.text();
  if (!text || text.trim() === "") {
    return { diagnostics: null, summary: null };
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new InstantlyApiError(res.status, `Invalid JSON response: ${text.slice(0, 100)}`);
  }

  const result = SendingStatusResponseSchema.safeParse(json);
  if (!result.success) {
    // Return a best-effort parse rather than crashing
    return { diagnostics: null, summary: null };
  }
  return result.data;
}

/**
 * GET /api/v2/emails?email_type=received — list received emails (prospect replies).
 * Rate limit: 20 req/min. Paginated via starting_after.
 * Source: https://developer.instantly.ai/api-reference/email/list-email (2026-11-30)
 */
export async function listReceivedEmails(
  apiKey: string,
  opts?: { limit?: number; starting_after?: string; latest_of_thread?: boolean },
): Promise<{ items: ReceivedEmail[]; nextCursor: string | null }> {
  const params = new URLSearchParams();
  params.set("email_type", "received");
  params.set("limit", String(opts?.limit ?? 50));
  params.set("sort_order", "desc");
  if (opts?.starting_after) params.set("starting_after", opts.starting_after);
  if (opts?.latest_of_thread) params.set("latest_of_thread", "true");

  const res = await fetch(`${BASE}/emails?${params}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch { /* ignore */ }
    throw new InstantlyApiError(res.status, msg);
  }

  const json = await res.json() as Record<string, unknown>;
  const rawItems = Array.isArray(json?.items) ? json.items : [];

  // Parse items individually so one bad item doesn't drop the whole list
  const items: ReceivedEmail[] = [];
  for (const item of rawItems as unknown[]) {
    const r = ReceivedEmailSchema.safeParse(item);
    if (r.success) items.push(r.data);
  }

  const nextCursor = typeof json?.next_starting_after === "string" ? json.next_starting_after : null;
  return { items, nextCursor };
}

/**
 * GET /api/v2/emails?search=thread:{threadId} — fetch all emails in a thread.
 * Source: https://developer.instantly.ai/api-reference/email/list-email (2026-11-30)
 */
export async function getEmailThread(
  apiKey: string,
  threadId: string,
): Promise<ReceivedEmail[]> {
  const params = new URLSearchParams();
  params.set("search", `thread:${threadId}`);
  params.set("limit", "20");
  params.set("sort_order", "asc");

  const res = await fetch(`${BASE}/emails?${params}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch { /* ignore */ }
    throw new InstantlyApiError(res.status, msg);
  }

  const json = await res.json() as Record<string, unknown>;
  const rawItems = Array.isArray(json?.items) ? json.items : [];

  const items: ReceivedEmail[] = [];
  for (const item of rawItems as unknown[]) {
    const r = ReceivedEmailSchema.safeParse(item);
    if (r.success) items.push(r.data);
  }
  return items;
}

/**
 * POST /api/v2/emails/reply — reply to an email via Instantly.
 *
 * THIS IS A REAL OUTBOUND ACTION. Callers must enforce auth (requireAdmin),
 * confirmation UI, and audit logging before invoking this.
 *
 * Source: https://developer.instantly.ai/api-reference/email/reply-to-an-email (2026-11-30)
 */
export async function replyToEmail(
  apiKey: string,
  params: ReplyRequest,
): Promise<ReceivedEmail> {
  const res = await fetch(`${BASE}/emails/reply`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch { /* ignore */ }
    throw new InstantlyApiError(res.status, msg);
  }

  const json = await res.json();
  const result = ReceivedEmailSchema.safeParse(json);
  if (!result.success) {
    throw new InstantlyApiError(res.status, "Invalid response shape from reply endpoint");
  }
  return result.data;
}

/**
 * GET /api/v2/campaigns/analytics/steps
 * Returns per-step, per-variant stats: sent, replies, reply rate.
 * Source: https://developer.instantly.ai/api-reference/campaign/get-campaign-steps-analytics
 * Verified: 2026-11-30
 */
export async function getCampaignStepAnalytics(
  apiKey: string,
  opts?: { campaign_id?: string; start_date?: string; end_date?: string },
): Promise<CampaignStepAnalytics[]> {
  const params = new URLSearchParams();
  if (opts?.campaign_id) params.set("campaign_id", opts.campaign_id);
  if (opts?.start_date) params.set("start_date", opts.start_date);
  if (opts?.end_date) params.set("end_date", opts.end_date);
  const qs = params.toString();
  return request(apiKey, `/campaigns/analytics/steps${qs ? `?${qs}` : ""}`, z.array(CampaignStepAnalyticsSchema));
}

/**
 * GET /api/v2/accounts/analytics/daily
 * Returns per-account, per-day stats: sent, bounced, replies, etc.
 * Max date range: 31 days. Defaults to last 30 days.
 * Source: https://developer.instantly.ai/api-reference/account/get-daily-account-analytics
 * Verified: 2026-11-30
 */
export async function getAccountDailyAnalytics(
  apiKey: string,
  opts?: { start_date?: string; end_date?: string; emails?: string[] },
): Promise<AccountDailyAnalytics[]> {
  const params = new URLSearchParams();
  if (opts?.start_date) params.set("start_date", opts.start_date);
  if (opts?.end_date) params.set("end_date", opts.end_date);
  if (opts?.emails) {
    for (const email of opts.emails) {
      params.append("emails", email);
    }
  }
  const qs = params.toString();
  return request(apiKey, `/accounts/analytics/daily${qs ? `?${qs}` : ""}`, z.array(AccountDailyAnalyticsSchema));
}

/**
 * POST /api/v2/accounts/warmup-analytics
 * Returns warmup stats per account (sent, received, inbox, spam, health score).
 * Body: { emails: string[] } (1-100 items).
 * Source: https://developer.instantly.ai/api-reference/account/get-warmup-analytics
 * Verified: 2026-11-30
 */
export async function getWarmupAnalytics(
  apiKey: string,
  accountEmails: string[],
): Promise<WarmupAnalyticsResponse> {
  if (accountEmails.length === 0) {
    return { email_date_data: {}, aggregate_data: {} };
  }

  // API accepts max 100 emails per call
  const emails = accountEmails.slice(0, 100);

  const res = await fetch(`${BASE}/accounts/warmup-analytics`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ emails }),
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch { /* ignore */ }
    throw new InstantlyApiError(res.status, msg);
  }

  const text = await res.text();
  if (!text || text.trim() === "") {
    return { email_date_data: {}, aggregate_data: {} };
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new InstantlyApiError(res.status, `Invalid JSON response: ${text.slice(0, 100)}`);
  }

  const result = WarmupAnalyticsResponseSchema.safeParse(json);
  if (!result.success) {
    // Return empty rather than crashing — warmup data is supplementary
    return { email_date_data: {}, aggregate_data: {} };
  }
  return result.data;
}
