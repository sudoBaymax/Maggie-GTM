-- CreateTable
CREATE TABLE "linkedin_weekly_rows" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "campaign" TEXT NOT NULL,
    "connectsSent" INTEGER NOT NULL DEFAULT 0,
    "connectsAccepted" INTEGER NOT NULL DEFAULT 0,
    "messagesSent" INTEGER NOT NULL DEFAULT 0,
    "messagesSeen" INTEGER NOT NULL DEFAULT 0,
    "reactions" INTEGER NOT NULL DEFAULT 0,
    "replies" INTEGER NOT NULL DEFAULT 0,
    "positiveReplies" INTEGER NOT NULL DEFAULT 0,
    "videosSent" INTEGER NOT NULL DEFAULT 0,
    "groupChats" INTEGER NOT NULL DEFAULT 0,
    "meetingsBooked" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "linkedin_weekly_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "linkedin_weekly_rows_date_campaign_key" ON "linkedin_weekly_rows"("date", "campaign");
