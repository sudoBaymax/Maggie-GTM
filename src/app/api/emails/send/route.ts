import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/gmail";
import { z } from "zod";

const sendEmailSchema = z.object({
  campaignId: z.string(),
  leadId: z.string(),
  subject: z.string().min(1),
  body: z.string().min(1),
  sequenceId: z.string().optional(),
  scheduledAt: z.string().datetime().optional(),
});

export async function POST(request: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  try {
    const body = await request.json();
    const data = sendEmailSchema.parse(body);

    // Get the lead
    const lead = await prisma.lead.findUnique({
      where: { id: data.leadId },
    });
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    // Check if lead is on Do Not Contact
    if (lead.status === "DO_NOT_CONTACT") {
      return NextResponse.json(
        { error: "Lead is marked as Do Not Contact" },
        { status: 403 }
      );
    }

    // Create the email record
    const campaignEmail = await prisma.campaignEmail.create({
      data: {
        campaignId: data.campaignId,
        sequenceId: data.sequenceId,
        leadId: data.leadId,
        senderId: session.user.id,
        subject: data.subject,
        body: data.body,
        status: data.scheduledAt ? "SCHEDULED" : "SENDING",
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
      },
    });

    // If not scheduled, send immediately
    if (!data.scheduledAt) {
      try {
        const { messageId, threadId } = await sendEmail(
          session.user.id,
          lead.email,
          data.subject,
          data.body
        );

        await prisma.campaignEmail.update({
          where: { id: campaignEmail.id },
          data: {
            status: "SENT",
            messageId,
            threadId,
            sentAt: new Date(),
          },
        });

        // Update lead status
        if (lead.status === "NEW") {
          await prisma.lead.update({
            where: { id: lead.id },
            data: { status: "CONTACTED" },
          });
        }

        // Log activity
        await prisma.activityLog.create({
          data: {
            userId: session.user.id,
            action: "SEND_EMAIL",
            entityType: "CampaignEmail",
            entityId: campaignEmail.id,
            metadata: { to: lead.email, subject: data.subject },
          },
        });

        return NextResponse.json({
          success: true,
          emailId: campaignEmail.id,
          messageId,
        });
      } catch (sendError) {
        // Mark as failed
        await prisma.campaignEmail.update({
          where: { id: campaignEmail.id },
          data: { status: "FAILED" },
        });

        console.error("Email send error:", sendError);
        return NextResponse.json(
          { error: "Failed to send email via Gmail" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      emailId: campaignEmail.id,
      scheduled: true,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Send email error:", error);
    return NextResponse.json(
      { error: "Failed to process email" },
      { status: 500 }
    );
  }
}
