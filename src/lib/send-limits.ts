import { prisma } from "@/lib/prisma";

const DEFAULT_DAILY_LIMIT = 30;

/**
 * Check if a sender can send more emails today.
 * Returns { allowed: boolean, sent: number, limit: number, remaining: number }
 */
export async function checkSendLimit(senderId: string, senderEmail: string) {
  const domain = senderEmail.split("@")[1];

  // Get the domain-specific limit, or use default
  const limitRecord = await prisma.sendLimit.findUnique({
    where: { domain },
  });
  const dailyLimit = limitRecord?.dailyLimit || DEFAULT_DAILY_LIMIT;

  // Count emails sent today by this user
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const sentToday = await prisma.campaignEmail.count({
    where: {
      senderId,
      sentAt: { gte: todayStart },
      status: { in: ["SENT", "DELIVERED", "OPENED", "REPLIED"] },
    },
  });

  return {
    allowed: sentToday < dailyLimit,
    sent: sentToday,
    limit: dailyLimit,
    remaining: Math.max(0, dailyLimit - sentToday),
  };
}

/**
 * Check limits for all senders and return distribution-safe counts.
 */
export async function getAvailableCapacity(senderIds: string[], senderEmails: string[]) {
  const capacities = await Promise.all(
    senderIds.map((id, i) => checkSendLimit(id, senderEmails[i]))
  );

  return capacities.map((c, i) => ({
    senderId: senderIds[i],
    email: senderEmails[i],
    ...c,
  }));
}
