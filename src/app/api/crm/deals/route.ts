import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DECRYPTION_FAILED } from "@/lib/prisma-encryption";
import {
  listAllDeals,
  listDealPipelines,
  batchGetDealContactAssociations,
  batchGetDealMeetingAssociations,
  getContactsByIds,
  getMeetingsByIds,
  getPortalId,
  HubSpotAuthError,
  HubSpotApiError,
} from "@/lib/connectors/hubspot/client";

/**
 * GET /api/crm/deals
 *
 * Returns all HubSpot deals grouped by pipeline stage, with associated
 * contact info and pipeline stage metadata. Read-only.
 *
 * Response shape:
 * {
 *   stages: { id, label, displayOrder, deals: [...] }[],
 *   totalDeals: number,
 *   portalId: number,
 *   fetchedAt: string,
 * }
 */
export async function GET() {
  // Auth: any authenticated user can view the CRM board
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Fetch the HubSpot connector from DB (same pattern as sync/runner.ts)
  const connector = await prisma.connector.findUnique({
    where: { connectorType: "hubspot" },
  });

  if (!connector || connector.status !== "CONNECTED") {
    return NextResponse.json(
      {
        error: "HubSpot is not connected. Go to Connectors to set it up.",
        code: "HUBSPOT_NOT_CONNECTED",
      },
      { status: 503 }
    );
  }

  if (!connector.apiKey || connector.apiKey === DECRYPTION_FAILED) {
    return NextResponse.json(
      {
        error: "HubSpot API key could not be decrypted. Reconnect the integration.",
        code: "HUBSPOT_KEY_ERROR",
      },
      { status: 503 }
    );
  }

  const token = connector.apiKey;

  try {
    // Fetch deals, pipelines, and portal ID in parallel
    const [deals, pipelines, portalId] = await Promise.all([
      listAllDeals(token),
      listDealPipelines(token),
      getPortalId(token),
    ]);

    // Build a stage lookup: stageId -> { label, displayOrder, pipelineId }
    const stageMap = new Map<
      string,
      { label: string; displayOrder: number; pipelineId: string }
    >();
    for (const pipeline of pipelines) {
      for (const stage of pipeline.stages) {
        stageMap.set(stage.id, {
          label: stage.label,
          displayOrder: stage.displayOrder,
          pipelineId: pipeline.id,
        });
      }
    }

    // Fetch contact associations for all deals
    const dealIds = deals.map((d) => d.id);
    const dealContactMap = await batchGetDealContactAssociations(token, dealIds);

    // Collect all unique contact IDs
    const allContactIds: string[] = [];
    for (const contactIds of dealContactMap.values()) {
      allContactIds.push(...contactIds);
    }

    // Fetch contact details
    const contactsMap = await getContactsByIds(token, allContactIds);

    // Fetch meeting associations for all deals
    const dealMeetingMap = await batchGetDealMeetingAssociations(token, dealIds);

    // Collect all unique meeting IDs
    const allMeetingIds: string[] = [];
    for (const meetingIds of dealMeetingMap.values()) {
      allMeetingIds.push(...meetingIds);
    }

    // Fetch meeting details (start times)
    const meetingsMap = await getMeetingsByIds(token, allMeetingIds);

    // For each deal, find the next upcoming meeting
    const now = new Date();
    const dealNextMeetingMap = new Map<string, string | null>();

    for (const [dealId, meetingIds] of dealMeetingMap) {
      let nextMeeting: Date | null = null;

      for (const meetingId of meetingIds) {
        const meeting = meetingsMap.get(meetingId);
        if (!meeting?.startTime) continue;

        const startTime = new Date(meeting.startTime);
        if (isNaN(startTime.getTime())) continue;

        // Only consider future meetings
        if (startTime > now) {
          if (!nextMeeting || startTime < nextMeeting) {
            nextMeeting = startTime;
          }
        }
      }

      dealNextMeetingMap.set(dealId, nextMeeting ? nextMeeting.toISOString() : null);
    }

    // Build the response: deals grouped by stage
    interface DealCard {
      id: string;
      dealname: string | null;
      amount: string | null;
      dealstage: string | null;
      pipeline: string | null;
      closedate: string | null;
      createdate: string | null;
      hs_lastmodifieddate: string | null;
      contactName: string | null;
      contactCompany: string | null;
      nextMeetingAt: string | null;
      hubspotUrl: string;
    }

    interface StageGroup {
      id: string;
      label: string;
      displayOrder: number;
      deals: DealCard[];
    }

    const stageGroups = new Map<string, StageGroup>();

    // Initialize stage groups from pipeline metadata
    for (const [stageId, stageInfo] of stageMap) {
      stageGroups.set(stageId, {
        id: stageId,
        label: stageInfo.label,
        displayOrder: stageInfo.displayOrder,
        deals: [],
      });
    }

    // Place each deal into its stage group
    for (const deal of deals) {
      const stageId = deal.properties.dealstage;
      if (!stageId) continue;

      // Get the primary contact for this deal
      const contactIds = dealContactMap.get(deal.id) ?? [];
      let contactName: string | null = null;
      let contactCompany: string | null = null;

      if (contactIds.length > 0) {
        const contact = contactsMap.get(contactIds[0]);
        if (contact) {
          const parts = [contact.firstname, contact.lastname].filter(Boolean);
          contactName = parts.length > 0 ? parts.join(" ") : null;
          contactCompany = contact.company;
        }
      }

      const card: DealCard = {
        id: deal.id,
        dealname: deal.properties.dealname ?? null,
        amount: deal.properties.amount ?? null,
        dealstage: stageId,
        pipeline: deal.properties.pipeline ?? null,
        closedate: deal.properties.closedate ?? null,
        createdate: deal.properties.createdate ?? null,
        hs_lastmodifieddate: deal.properties.hs_lastmodifieddate ?? null,
        contactName,
        contactCompany: contactCompany ?? null,
        nextMeetingAt: dealNextMeetingMap.get(deal.id) ?? null,
        hubspotUrl: `https://app.hubspot.com/contacts/${portalId}/deal/${deal.id}`,
      };

      // Ensure stage group exists (deal may reference a stage not in our pipeline data)
      if (!stageGroups.has(stageId)) {
        stageGroups.set(stageId, {
          id: stageId,
          label: stageId, // fallback: use the ID as the label
          displayOrder: 999,
          deals: [],
        });
      }

      stageGroups.get(stageId)!.deals.push(card);
    }

    // Sort stages by displayOrder, return as array
    const stages = [...stageGroups.values()].sort(
      (a, b) => a.displayOrder - b.displayOrder
    );

    return NextResponse.json({
      stages,
      totalDeals: deals.length,
      portalId,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err instanceof HubSpotAuthError) {
      return NextResponse.json(
        { error: "HubSpot token expired or invalid. Reconnect the integration.", code: "HUBSPOT_AUTH_ERROR" },
        { status: 502 }
      );
    }
    if (err instanceof HubSpotApiError) {
      return NextResponse.json(
        { error: `HubSpot API error: ${err.message}`, code: "HUBSPOT_API_ERROR" },
        { status: 502 }
      );
    }
    console.error("CRM deals fetch error:", err);
    return NextResponse.json(
      { error: "Failed to fetch CRM data", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
