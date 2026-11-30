-- CreateTable
CREATE TABLE "weekly_notes" (
    "id" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weekly_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "weekly_notes_weekStart_key" ON "weekly_notes"("weekStart");
