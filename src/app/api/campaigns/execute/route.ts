import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/gmail";
import { checkSendLimit } from "@/lib/send-limits";
import { z } from "zod";

const executeSchema = z.object({
  campaignId: z.string(),
  leadIds: z.array(z.string()).optional(), // specific leads, or all uncontacted if omitted
  subjectTemplate: z.string().min(1),
  bodyTemplate: z.string().min(1),
  useAI: z.boolean().default(true), // let Claude personalize
  dryRun: z.boolean().default(false), // preview without sending
});

/**
 * POST /api/campaigns/execute
 *
 * 1. Takes a campaign + email template
 * 2. Distributes leads across all Gmail-connected team members (round-robin)
 * 3. If useAI=true, calls Claude to personalize each email
 * 4. Sends via each team member's Gmail
 */
export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = executeSchema.parse(body);

    // Verify campaign exists
    const campaign = await prisma.campaign.findUnique({
      where: { id: data.campaignId },
    });
    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    // Get all Gmail-connected users
    const gmailUsers = await prisma.gmailConnection.findMany({
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    if (gmailUsers.length === 0) {
      return NextResponse.json(
        { error: "No team members have Gmail connected. Everyone needs to sign in with Google first." },
        { status: 400 }
      );
    }

    // Get leads to email
    let leads;
    if (data.leadIds && data.leadIds.length > 0) {
      leads = await prisma.lead.findMany({
        where: {
          id: { in: data.leadIds },
          status: { notIn: ["BOUNCED", "DO_NOT_CONTACT"] },
        },
      });
    } else {
      // Get all leads not yet contacted in this campaign
      const alreadySent = await prisma.campaignEmail.findMany({
        where: { campaignId: data.campaignId },
        select: { leadId: true },
      });
      const sentLeadIds = alreadySent.map((e) => e.leadId);

      leads = await prisma.lead.findMany({
        where: {
          status: { notIn: ["BOUNCED", "DO_NOT_CONTACT"] },
          id: { notIn: sentLeadIds },
        },
      });
    }

    if (leads.length === 0) {
      return NextResponse.json(
        { error: "No eligible leads to email" },
        { status: 400 }
      );
    }

    // Distribute leads across senders (round-robin)
    const assignments: Array<{
      lead: typeof leads[0];
      sender: typeof gmailUsers[0];
      subject: string;
      body: string;
    }> = [];

    // Get Claude API key for personalization
    let claudeApiKey: string | null = null;
    if (data.useAI) {
      const claudeConnector = await prisma.connector.findUnique({
        where: { connectorType: "claude" },
      });
      claudeApiKey = claudeConnector?.apiKey || process.env.ANTHROPIC_API_KEY || null;
    }

    for (let i = 0; i < leads.length; i++) {
      const lead = leads[i];
      const sender = gmailUsers[i % gmailUsers.length];

      let subject = fillTemplate(data.subjectTemplate, lead, sender.user);
      let body = fillTemplate(data.bodyTemplate, lead, sender.user);

      // AI personalization
      if (data.useAI && claudeApiKey) {
        try {
          const personalized = await personalizeWithClaude(
            claudeApiKey,
            subject,
            body,
            lead,
            sender.user
          );
          subject = personalized.subject;
          body = personalized.body;
        } catch (err) {
          console.error(`Claude personalization failed for ${lead.email}:`, err);
          // Fall back to template-filled version
        }
      }

      assignments.push({ lead, sender, subject, body });
    }

    // Dry run — return preview without sending
    if (data.dryRun) {
      return NextResponse.json({
        dryRun: true,
        totalLeads: leads.length,
        totalSenders: gmailUsers.length,
        leadsPerSender: gmailUsers.map((s) => ({
          sender: s.user.name,
          email: s.email,
          count: assignments.filter((a) => a.sender.userId === s.userId).length,
        })),
        preview: assignments.slice(0, 5).map((a) => ({
          to: a.lead.email,
          from: a.sender.email,
          subject: a.subject,
          bodyPreview: a.body.substring(0, 200),
        })),
      });
    }

    // Execute — send all emails
    const results: Array<{
      leadEmail: string;
      senderEmail: string;
      status: "sent" | "failed";
      error?: string;
    }> = [];

    // Update campaign status
    await prisma.campaign.update({
      where: { id: data.campaignId },
      data: { status: "ACTIVE" },
    });

    for (const assignment of assignments) {
      try {
        // Check send limit before sending
        const limitCheck = await checkSendLimit(
          assignment.sender.userId,
          assignment.sender.email
        );
        if (!limitCheck.allowed) {
          results.push({
            leadEmail: assignment.lead.email,
            senderEmail: assignment.sender.email,
            status: "failed" as const,
            error: `Daily send limit reached (${limitCheck.limit}/day)`,
          });
          continue;
        }

        const { messageId, threadId } = await sendEmail(
          assignment.sender.userId,
          assignment.lead.email,
          assignment.subject,
          assignment.body
        );

        // Record the sent email
        await prisma.campaignEmail.create({
          data: {
            campaignId: data.campaignId,
            leadId: assignment.lead.id,
            senderId: assignment.sender.userId,
            subject: assignment.subject,
            body: assignment.body,
            status: "SENT",
            messageId,
            threadId,
            sentAt: new Date(),
          },
        });

        // Update lead status
        if (assignment.lead.status === "NEW") {
          await prisma.lead.update({
            where: { id: assignment.lead.id },
            data: { status: "CONTACTED" },
          });
        }

        results.push({
          leadEmail: assignment.lead.email,
          senderEmail: assignment.sender.email,
          status: "sent",
        });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Unknown error";
        console.error(`Failed to send to ${assignment.lead.email}:`, errorMsg);

        await prisma.campaignEmail.create({
          data: {
            campaignId: data.campaignId,
            leadId: assignment.lead.id,
            senderId: assignment.sender.userId,
            subject: assignment.subject,
            body: assignment.body,
            status: "FAILED",
          },
        });

        results.push({
          leadEmail: assignment.lead.email,
          senderEmail: assignment.sender.email,
          status: "failed",
          error: errorMsg,
        });
      }
    }

    const sent = results.filter((r) => r.status === "sent").length;
    const failed = results.filter((r) => r.status === "failed").length;

    await prisma.activityLog.create({
      data: {
        userId: session!.user.id,
        action: "EXECUTE_CAMPAIGN",
        entityType: "Campaign",
        entityId: data.campaignId,
        metadata: { sent, failed, totalLeads: leads.length },
      },
    });

    return NextResponse.json({
      success: true,
      sent,
      failed,
      total: leads.length,
      results,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: err.issues },
        { status: 400 }
      );
    }
    console.error("Campaign execution error:", err);
    return NextResponse.json(
      { error: "Campaign execution failed" },
      { status: 500 }
    );
  }
}

// --- Template filling ---

function fillTemplate(
  template: string,
  lead: { firstName?: string | null; lastName?: string | null; company?: string | null; title?: string | null; email: string },
  sender: { name: string; email: string }
): string {
  return template
    .replace(/\{\{firstName\}\}/g, lead.firstName || "there")
    .replace(/\{\{lastName\}\}/g, lead.lastName || "")
    .replace(/\{\{fullName\}\}/g, [lead.firstName, lead.lastName].filter(Boolean).join(" ") || "there")
    .replace(/\{\{company\}\}/g, lead.company || "your company")
    .replace(/\{\{title\}\}/g, lead.title || "your role")
    .replace(/\{\{email\}\}/g, lead.email)
    .replace(/\{\{senderName\}\}/g, sender.name)
    .replace(/\{\{senderEmail\}\}/g, sender.email)
    .replace(/\{\{senderFirstName\}\}/g, sender.name.split(" ")[0]);
}

// --- Claude personalization ---

async function personalizeWithClaude(
  apiKey: string,
  subject: string,
  body: string,
  lead: { firstName?: string | null; lastName?: string | null; company?: string | null; title?: string | null; email: string },
  sender: { name: string; email: string }
): Promise<{ subject: string; body: string }> {
  const prompt = `You are a cold email specialist at Magni (magnihq.com). Personalize this email for the recipient. Keep the core message and CTA identical — only adjust the opening line and any references to make it feel 1:1. Do NOT add fluff, compliments about their LinkedIn, or generic "I noticed your company..." lines. Be direct and human.

RECIPIENT:
- Name: ${lead.firstName || "Unknown"} ${lead.lastName || ""}
- Company: ${lead.company || "Unknown"}
- Title: ${lead.title || "Unknown"}
- Email: ${lead.email}

SENDER:
- Name: ${sender.name}
- Email: ${sender.email}

DRAFT SUBJECT: ${subject}

DRAFT BODY:
${body}

Respond with ONLY valid JSON in this exact format, no markdown:
{"subject": "...", "body": "..."}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) {
    throw new Error(`Claude API error: ${res.status}`);
  }

  const result = await res.json();
  const text = result.content?.[0]?.text;

  if (!text) throw new Error("Empty Claude response");

  const parsed = JSON.parse(text);
  return { subject: parsed.subject, body: parsed.body };
}
