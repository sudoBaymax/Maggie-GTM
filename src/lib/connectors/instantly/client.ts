import { z } from "zod";
import {
  CampaignSchema,
  CampaignAnalyticsSchema,
  AccountSchema,
  DailyAnalyticsSchema,
  EmailSchema,
  LeadSchema,
  SendingStatusResponseSchema,
  type Campaign,
  type CampaignAnalytics,
  type Account,
  type DailyAnalytics,
  type Email,
  type Lead,
  type SendingStatusResponse,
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
