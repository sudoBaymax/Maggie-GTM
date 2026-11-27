-- CreateEnum
CREATE TYPE "VideoStatus" AS ENUM ('QUEUED', 'GENERATING_AUDIO', 'SWAPPING_AUDIO', 'LIP_SYNCING', 'CHECKING', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED', 'SENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "LinkedInAction" AS ENUM ('CONNECTION_REQUEST', 'VIDEO_SENT', 'MESSAGE_SENT', 'REPLY_RECEIVED', 'GROUP_CHAT_CREATED');

-- CreateTable
CREATE TABLE "video_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "industry" TEXT,
    "fileUrl" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "nameStartMs" INTEGER NOT NULL,
    "nameEndMs" INTEGER NOT NULL,
    "companyStartMs" INTEGER NOT NULL,
    "companyEndMs" INTEGER NOT NULL,
    "transcript" TEXT,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "video_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_videos" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "status" "VideoStatus" NOT NULL DEFAULT 'QUEUED',
    "nameAudioUrl" TEXT,
    "companyAudioUrl" TEXT,
    "syncJobId" TEXT,
    "outputUrl" TEXT,
    "sttCheckPassed" BOOLEAN,
    "sttCheckResult" TEXT,
    "errorMessage" TEXT,
    "generatedForId" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "linkedin_touches" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "type" "LinkedInAction" NOT NULL,
    "aimfoxId" TEXT,
    "videoId" TEXT,
    "sentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "replyText" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "linkedin_touches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "send_limits" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "dailyLimit" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "send_limits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lead_videos_status_idx" ON "lead_videos"("status");

-- CreateIndex
CREATE INDEX "lead_videos_leadId_idx" ON "lead_videos"("leadId");

-- CreateIndex
CREATE INDEX "lead_videos_templateId_idx" ON "lead_videos"("templateId");

-- CreateIndex
CREATE INDEX "linkedin_touches_leadId_idx" ON "linkedin_touches"("leadId");

-- CreateIndex
CREATE INDEX "linkedin_touches_type_idx" ON "linkedin_touches"("type");

-- CreateIndex
CREATE UNIQUE INDEX "send_limits_domain_key" ON "send_limits"("domain");

-- AddForeignKey
ALTER TABLE "video_templates" ADD CONSTRAINT "video_templates_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_videos" ADD CONSTRAINT "lead_videos_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "video_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_videos" ADD CONSTRAINT "lead_videos_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_videos" ADD CONSTRAINT "lead_videos_generatedForId_fkey" FOREIGN KEY ("generatedForId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "linkedin_touches" ADD CONSTRAINT "linkedin_touches_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
