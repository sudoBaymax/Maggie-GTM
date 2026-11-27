import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { getGmailClient, ensureMaggieLabel } from "@/lib/gmail";

/**
 * POST /api/emails/track — Check for replies and bounces on sent campaign emails
 * Admin only, or called by cron with CRON_SECRET header
 */
export async function POST(request: NextRequest) {
  // Allow cron access via secret, otherwise require admin
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    // Cron access granted
  } else {
    const { error } = await requireAdmin();
    if (error) return error;
  }

  try {
    // Get all users with Gmail connected
    const gmailUsers = await prisma.gmailConnection.findMany({
      select: { userId: true },
    });

    let repliesFound = 0;
    let bouncesFound = 0;

    for (const { userId } of gmailUsers) {
      try {
        const gmail = await getGmailClient(userId);
        const labelId = await ensureMaggieLabel(userId);

        // Get all sent campaign emails that haven't been checked for replies
        const pendingEmails = await prisma.campaignEmail.findMany({
          where: {
            senderId: userId,
            status: { in: ["SENT", "DELIVERED"] },
            threadId: { not: null },
          },
          select: { id: true, threadId: true, messageId: true, leadId: true },
        });

        for (const email of pendingEmails) {
          if (!email.threadId) continue;

          try {
            // Check the thread for new messages
            const thread = await gmail.users.threads.get({
              userId: "me",
              id: email.threadId,
              format: "minimal",
            });

            const messages = thread.data.messages || [];

            // If there are more messages than just ours, someone replied
            const ourMessageIndex = messages.findIndex(
              (m) => m.id === email.messageId
            );

            if (ourMessageIndex >= 0 && messages.length > ourMessageIndex + 1) {
              // There's a message after ours = reply
              const replyMsg = messages[ourMessageIndex + 1];
              const replyDate = replyMsg.internalDate
                ? new Date(parseInt(replyMsg.internalDate))
                : new Date();

              await prisma.campaignEmail.update({
                where: { id: email.id },
                data: { status: "REPLIED", repliedAt: replyDate },
              });

              // Update lead status
              await prisma.lead.update({
                where: { id: email.leadId },
                data: { status: "REPLIED" },
              });

              repliesFound++;
            }

            // Check for bounce (look for MAILER-DAEMON in thread)
            const hasBounce = messages.some((m) =>
              m.labelIds?.includes("CATEGORY_UPDATES") &&
              messages.length === 2
            );

            if (hasBounce && messages.length === 2) {
              // Simple bounce heuristic: thread has exactly 2 messages
              // and the second isn't from a human
              const secondMsg = messages[1];
              const headers = secondMsg.payload?.headers || [];
              const from = headers.find(
                (h) => h.name?.toLowerCase() === "from"
              )?.value;

              if (
                from &&
                (from.includes("mailer-daemon") ||
                  from.includes("postmaster") ||
                  from.includes("Mail Delivery"))
              ) {
                await prisma.campaignEmail.update({
                  where: { id: email.id },
                  data: {
                    status: "BOUNCED",
                    bouncedAt: new Date(),
                    bounceReason: "Email bounced (delivery failure)",
                  },
                });

                await prisma.lead.update({
                  where: { id: email.leadId },
                  data: { status: "BOUNCED" },
                });

                bouncesFound++;
              }
            }
          } catch {
            // Skip individual thread errors
          }
        }
      } catch {
        // Skip users whose Gmail connection failed
      }
    }

    return NextResponse.json({
      success: true,
      repliesFound,
      bouncesFound,
      checkedUsers: gmailUsers.length,
    });
  } catch (error) {
    console.error("Email tracking error:", error);
    return NextResponse.json(
      { error: "Tracking failed" },
      { status: 500 }
    );
  }
}
