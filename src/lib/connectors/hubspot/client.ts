import {
  HubSpotListResponseSchema,
  HubSpotSearchResponseSchema,
  HubSpotPipelinesResponseSchema,
  HubSpotPipelineStagesResponseSchema,
  BatchAssociationsResponseSchema,
  HubSpotPortalInfoSchema,
  type HubSpotListResponse,
  type HubSpotObject,
  type HubSpotPipelineStage,
} from "./types";

/**
 * HubSpot CRM v3 client.
 * Docs: https://developers.hubspot.com/docs/api/crm/contacts
 * Auth: Bearer token (private app token or OAuth access token).
 * Base: https://api.hubapi.com
 */

const BASE = "https://api.hubapi.com";
const TIMEOUT = 5000;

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

// ---- CRM Board helpers ----

/**
 * Fetch ALL deals using cursor-based pagination.
 * HubSpot max per page is 100; we loop until no more pages.
 * Safety cap: 2000 deals to prevent runaway loops.
 */
const MAX_DEALS = 2000;

export async function listAllDeals(
  token: string
): Promise<HubSpotObject[]> {
  const all: HubSpotObject[] = [];
  let after: string | undefined;

  do {
    const page = await listDeals(token, { limit: 100, after });
    all.push(...page.results);
    after = page.paging?.next?.after;
  } while (after && all.length < MAX_DEALS);

  return all;
}

/**
 * Fetch pipeline stages for the deal pipelines.
 * Docs: GET /crm/v3/pipelines/deals (read 2026-11-30)
 * Returns all pipelines with their stages.
 */
export async function listDealPipelines(
  token: string
): Promise<{ id: string; label: string; stages: HubSpotPipelineStage[] }[]> {
  const data = await get(token, "/crm/v3/pipelines/deals");
  const parsed = HubSpotPipelinesResponseSchema.parse(data);

  // For each pipeline, fetch its stages (the list endpoint may include them)
  const results: { id: string; label: string; stages: HubSpotPipelineStage[] }[] = [];

  for (const pipeline of parsed.results) {
    if (pipeline.stages && pipeline.stages.length > 0) {
      // Stages included inline
      results.push({
        id: pipeline.id,
        label: pipeline.label,
        stages: pipeline.stages,
      });
    } else {
      // Fetch stages separately
      const stageData = await get(
        token,
        `/crm/v3/pipelines/deals/${pipeline.id}/stages`
      );
      const stagesParsed = HubSpotPipelineStagesResponseSchema.parse(stageData);
      results.push({
        id: pipeline.id,
        label: pipeline.label,
        stages: stagesParsed.results,
      });
    }
  }

  return results;
}

/**
 * Batch-read contact associations for a list of deal IDs.
 * Docs: POST /crm/associations/v4/deal/contact/batch/read (read 2026-11-30)
 * Returns a map of dealId -> contactId[].
 * Processes in batches of 100 (API limit).
 */
export async function batchGetDealContactAssociations(
  token: string,
  dealIds: string[]
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (dealIds.length === 0) return result;

  // Process in batches of 100
  for (let i = 0; i < dealIds.length; i += 100) {
    const batch = dealIds.slice(i, i + 100);
    const data = await post(
      token,
      "/crm/v4/associations/deal/contact/batch/read",
      { inputs: batch.map((id) => ({ id })) }
    );
    const parsed = BatchAssociationsResponseSchema.parse(data);

    for (const item of parsed.results) {
      const contactIds = item.to.map((t: { toObjectId: string }) => t.toObjectId);
      result.set(item.from.id, contactIds);
    }
  }

  return result;
}

/**
 * Fetch contacts by IDs to get name + company info.
 * Uses the search endpoint to fetch up to 100 at a time.
 */
export async function getContactsByIds(
  token: string,
  contactIds: string[]
): Promise<Map<string, { firstname: string | null; lastname: string | null; company: string | null }>> {
  const result = new Map<string, { firstname: string | null; lastname: string | null; company: string | null }>();
  if (contactIds.length === 0) return result;

  // Deduplicate
  const unique = [...new Set(contactIds)];

  // Fetch in batches of 100 using the batch read endpoint
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const data = await post(token, "/crm/v3/objects/contacts/batch/read", {
      inputs: batch.map((id) => ({ id })),
      properties: ["firstname", "lastname", "company"],
    });
    const parsed = HubSpotListResponseSchema.parse(data);

    for (const contact of parsed.results) {
      result.set(contact.id, {
        firstname: contact.properties.firstname ?? null,
        lastname: contact.properties.lastname ?? null,
        company: contact.properties.company ?? null,
      });
    }
  }

  return result;
}

/**
 * Batch-read meeting associations for a list of deal IDs.
 * Docs: POST /crm/v4/associations/deal/meeting/batch/read (read 2026-11-30)
 * Returns a map of dealId -> meetingId[].
 * Processes in batches of 100 (API limit).
 */
export async function batchGetDealMeetingAssociations(
  token: string,
  dealIds: string[]
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (dealIds.length === 0) return result;

  for (let i = 0; i < dealIds.length; i += 100) {
    const batch = dealIds.slice(i, i + 100);
    const data = await post(
      token,
      "/crm/v4/associations/deal/meeting/batch/read",
      { inputs: batch.map((id) => ({ id })) }
    );
    const parsed = BatchAssociationsResponseSchema.parse(data);

    for (const item of parsed.results) {
      const meetingIds = item.to.map((t: { toObjectId: string }) => t.toObjectId);
      result.set(item.from.id, meetingIds);
    }
  }

  return result;
}

/**
 * Fetch meetings by IDs to get start time.
 * Uses the batch read endpoint, 100 at a time.
 * Returns a map of meetingId -> { startTime }.
 */
export async function getMeetingsByIds(
  token: string,
  meetingIds: string[]
): Promise<Map<string, { startTime: string | null }>> {
  const result = new Map<string, { startTime: string | null }>();
  if (meetingIds.length === 0) return result;

  const unique = [...new Set(meetingIds)];

  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const data = await post(token, "/crm/v3/objects/meetings/batch/read", {
      inputs: batch.map((id) => ({ id })),
      properties: ["hs_meeting_start_time", "hs_meeting_end_time"],
    });
    const parsed = HubSpotListResponseSchema.parse(data);

    for (const meeting of parsed.results) {
      result.set(meeting.id, {
        startTime: meeting.properties.hs_meeting_start_time ?? null,
      });
    }
  }

  return result;
}

/**
 * Get the HubSpot portal ID for constructing UI links.
 * Docs: GET /account-info/v3/details
 */
export async function getPortalId(token: string): Promise<number> {
  const data = await get(token, "/account-info/v3/details");
  const parsed = HubSpotPortalInfoSchema.parse(data);
  return parsed.portalId;
}
