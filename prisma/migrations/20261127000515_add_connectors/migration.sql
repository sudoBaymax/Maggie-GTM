-- CreateEnum
CREATE TYPE "ConnectorStatus" AS ENUM ('CONNECTED', 'DISCONNECTED', 'ERROR', 'WARMING');

-- CreateTable
CREATE TABLE "connectors" (
    "id" TEXT NOT NULL,
    "connectorType" TEXT NOT NULL,
    "status" "ConnectorStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "apiKey" TEXT,
    "config" JSONB,
    "account" TEXT,
    "errorMessage" TEXT,
    "connectedById" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "connectors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "connectors_connectorType_key" ON "connectors"("connectorType");

-- CreateIndex
CREATE INDEX "connectors_connectorType_idx" ON "connectors"("connectorType");

-- CreateIndex
CREATE INDEX "connectors_status_idx" ON "connectors"("status");

-- AddForeignKey
ALTER TABLE "connectors" ADD CONSTRAINT "connectors_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
