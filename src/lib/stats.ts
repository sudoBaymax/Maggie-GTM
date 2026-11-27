import { prisma } from "@/lib/prisma";

export interface EmailStats {
  totalSent: number;
  totalDelivered: number;
  totalBounced: number;
  totalOpened: number;
  totalReplied: number;
  totalBooked: number;
  deliveryRate: number;
  bounceRate: number;
  openRate: number;
  replyRate: number;
  bookingRate: number;
}

export interface UserStats extends EmailStats {
  userId: string;
  userName: string;
  userEmail: string;
}

export interface DuplicateLead {
  leadEmail: string;
  leadName: string;
  company: string | null;
  senderCount: number;
  senders: string[];
  totalEmailsSent: number;
}

/**
 * Get email statistics for the entire organization.
 */
export async function getOrgStats(
  dateFrom?: Date,
  dateTo?: Date
): Promise<EmailStats> {
  const where = buildDateFilter(dateFrom, dateTo);

  const [sent, delivered, bounced, opened, replied, booked] =
    await Promise.all([
      prisma.campaignEmail.count({ where: { ...where, status: { not: "DRAFT" } } }),
      prisma.campaignEmail.count({ where: { ...where, deliveredAt: { not: null } } }),
      prisma.campaignEmail.count({ where: { ...where, bouncedAt: { not: null } } }),
      prisma.campaignEmail.count({ where: { ...where, openedAt: { not: null } } }),
      prisma.campaignEmail.count({ where: { ...where, repliedAt: { not: null } } }),
      prisma.campaignEmail.count({
        where: {
          ...where,
          lead: { status: "BOOKED" },
        },
      }),
    ]);

  return calculateRates(sent, delivered, bounced, opened, replied, booked);
}

/**
 * Get email statistics per user.
 */
export async function getPerUserStats(
  dateFrom?: Date,
  dateTo?: Date
): Promise<UserStats[]> {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true },
  });

  const where = buildDateFilter(dateFrom, dateTo);

  const stats = await Promise.all(
    users.map(async (user) => {
      const userWhere = { ...where, senderId: user.id };

      const [sent, delivered, bounced, opened, replied, booked] =
        await Promise.all([
          prisma.campaignEmail.count({
            where: { ...userWhere, status: { not: "DRAFT" } },
          }),
          prisma.campaignEmail.count({
            where: { ...userWhere, deliveredAt: { not: null } },
          }),
          prisma.campaignEmail.count({
            where: { ...userWhere, bouncedAt: { not: null } },
          }),
          prisma.campaignEmail.count({
            where: { ...userWhere, openedAt: { not: null } },
          }),
          prisma.campaignEmail.count({
            where: { ...userWhere, repliedAt: { not: null } },
          }),
          prisma.campaignEmail.count({
            where: {
              ...userWhere,
              lead: { status: "BOOKED" },
            },
          }),
        ]);

      return {
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        ...calculateRates(sent, delivered, bounced, opened, replied, booked),
      };
    })
  );

  return stats;
}

/**
 * Find leads that have been contacted by multiple team members.
 */
export async function findDuplicateLeads(): Promise<DuplicateLead[]> {
  // Find leads who have received emails from more than one sender
  const duplicates = await prisma.$queryRaw<
    Array<{
      lead_id: string;
      lead_email: string;
      first_name: string | null;
      last_name: string | null;
      company: string | null;
      sender_count: bigint;
      total_emails: bigint;
    }>
  >`
    SELECT
      l.id as lead_id,
      l.email as lead_email,
      l."firstName" as first_name,
      l."lastName" as last_name,
      l.company,
      COUNT(DISTINCT ce."senderId") as sender_count,
      COUNT(ce.id) as total_emails
    FROM leads l
    JOIN campaign_emails ce ON ce."leadId" = l.id
    WHERE ce.status != 'DRAFT'
    GROUP BY l.id, l.email, l."firstName", l."lastName", l.company
    HAVING COUNT(DISTINCT ce."senderId") > 1
    ORDER BY sender_count DESC, total_emails DESC
  `;

  // Get sender names for each duplicate lead
  const result = await Promise.all(
    duplicates.map(async (dup) => {
      const senders = await prisma.campaignEmail.findMany({
        where: { leadId: dup.lead_id, status: { not: "DRAFT" } },
        select: { sender: { select: { name: true } } },
        distinct: ["senderId"],
      });

      return {
        leadEmail: dup.lead_email,
        leadName: [dup.first_name, dup.last_name].filter(Boolean).join(" "),
        company: dup.company,
        senderCount: Number(dup.sender_count),
        senders: senders.map((s) => s.sender.name),
        totalEmailsSent: Number(dup.total_emails),
      };
    })
  );

  return result;
}

/**
 * Get weekly email send volume for charting.
 */
export async function getWeeklyVolume(
  userId?: string,
  weeks: number = 12
): Promise<Array<{ week: string; sent: number; replied: number; booked: number }>> {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - weeks * 7);

  const whereBase = {
    sentAt: { gte: startDate },
    status: { not: "DRAFT" as const },
    ...(userId && { senderId: userId }),
  };

  const emails = await prisma.campaignEmail.findMany({
    where: whereBase,
    select: { sentAt: true, repliedAt: true, lead: { select: { status: true } } },
  });

  // Group by week
  const weekMap = new Map<string, { sent: number; replied: number; booked: number }>();

  for (let i = 0; i < weeks; i++) {
    const weekStart = new Date(startDate);
    weekStart.setDate(weekStart.getDate() + i * 7);
    const key = weekStart.toISOString().split("T")[0];
    weekMap.set(key, { sent: 0, replied: 0, booked: 0 });
  }

  for (const email of emails) {
    if (!email.sentAt) continue;
    const weekStart = getWeekStart(email.sentAt);
    const key = weekStart.toISOString().split("T")[0];
    const existing = weekMap.get(key);
    if (existing) {
      existing.sent++;
      if (email.repliedAt) existing.replied++;
      if (email.lead.status === "BOOKED") existing.booked++;
    }
  }

  return Array.from(weekMap.entries()).map(([week, data]) => ({
    week,
    ...data,
  }));
}

// --- Helpers ---

function buildDateFilter(dateFrom?: Date, dateTo?: Date) {
  const where: Record<string, unknown> = {};
  if (dateFrom || dateTo) {
    where.sentAt = {};
    if (dateFrom) (where.sentAt as Record<string, Date>).gte = dateFrom;
    if (dateTo) (where.sentAt as Record<string, Date>).lte = dateTo;
  }
  return where;
}

function calculateRates(
  sent: number,
  delivered: number,
  bounced: number,
  opened: number,
  replied: number,
  booked: number
): EmailStats {
  return {
    totalSent: sent,
    totalDelivered: delivered,
    totalBounced: bounced,
    totalOpened: opened,
    totalReplied: replied,
    totalBooked: booked,
    deliveryRate: sent > 0 ? (delivered / sent) * 100 : 0,
    bounceRate: sent > 0 ? (bounced / sent) * 100 : 0,
    openRate: delivered > 0 ? (opened / delivered) * 100 : 0,
    replyRate: delivered > 0 ? (replied / delivered) * 100 : 0,
    bookingRate: delivered > 0 ? (booked / delivered) * 100 : 0,
  };
}

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}
