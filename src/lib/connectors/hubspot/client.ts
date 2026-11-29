import {
  HubSpotListResponseSchema,
  HubSpotSearchResponseSchema,
  type HubSpotListResponse,
} from "./types";

/**
 * HubSpot CRM v3 client.
 * Docs: https://developers.hubspot.com/docs/api/crm/contacts
 * Auth: Bearer token (private app token or OAuth access token).
 * Base: https://api.hubapi.com
 */

const BASE = "https://api.hubapi.com";
const TIMEOUT = 10000;

export class HubSpotAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HubSpotAuthError";
  }
}

export class HubSpotApiError extends Error {
  constructor(public status: number, message: string) {
    super(`HubSpot API ${status}: ${message}`);
    this.name = "HubSpotApiError";
  }
}

async function get(token: string, path: string): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (res.status === 401) {
    throw new HubSpotAuthError("HubSpot returned 401 — token expired or invalid");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch {}
    throw new HubSpotApiError(res.status, msg);
  }

  return res.json();
}

async function post(token: string, path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (res.status === 401) {
    throw new HubSpotAuthError("HubSpot returned 401 — token expired or invalid");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let msg = body.slice(0, 200);
    try { const j = JSON.parse(body); if (j.message) msg = j.message; } catch {}
    throw new HubSpotApiError(res.status, msg);
  }

  return res.json();
}

const CONTACT_PROPERTIES = [
  "email", "firstname", "lastname", "company", "phone", "jobtitle",
  "lifecyclestage", "hs_lead_status", "createdate", "lastmodifieddate",
].join(",");

const DEAL_PROPERTIES = [
  "dealname", "dealstage", "amount", "pipeline",
  "closedate", "createdate", "hs_lastmodifieddate",
].join(",");

const COMPANY_PROPERTIES = [
  "name", "domain", "industry", "numberofemployees", "createdate",
].join(",");

export async function listContacts(
  token: string,
  opts?: { limit?: number; after?: string }
): Promise<HubSpotListResponse> {
  const params = new URLSearchParams();
  params.set("limit", String(opts?.limit ?? 100));
  params.set("properties", CONTACT_PROPERTIES);
  if (opts?.after) params.set("after", opts.after);
  const data = await get(token, `/crm/v3/objects/contacts?${params}`);
  return HubSpotListResponseSchema.parse(data);
}

export async function listDeals(
  token: string,
  opts?: { limit?: number; after?: string }
): Promise<HubSpotListResponse> {
  const params = new URLSearchParams();
  params.set("limit", String(opts?.limit ?? 100));
  params.set("properties", DEAL_PROPERTIES);
  if (opts?.after) params.set("after", opts.after);
  const data = await get(token, `/crm/v3/objects/deals?${params}`);
  return HubSpotListResponseSchema.parse(data);
}

export async function listCompanies(
  token: string,
  opts?: { limit?: number; after?: string }
): Promise<HubSpotListResponse> {
  const params = new URLSearchParams();
  params.set("limit", String(opts?.limit ?? 50));
  params.set("properties", COMPANY_PROPERTIES);
  if (opts?.after) params.set("after", opts.after);
  const data = await get(token, `/crm/v3/objects/companies?${params}`);
  return HubSpotListResponseSchema.parse(data);
}

export async function getContactCount(token: string): Promise<number> {
  const data = await post(token, "/crm/v3/objects/contacts/search", {
    filterGroups: [],
    limit: 0,
  });
  const parsed = HubSpotSearchResponseSchema.parse(data);
  return parsed.total;
}
