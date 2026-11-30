-- CreateEnum
CREATE TYPE "OtaWebhookEventStatus" AS ENUM ('PROCESSING', 'PROCESSED', 'IGNORED', 'FAILED');

-- CreateTable
CREATE TABLE "OtaWebhookEvent" (
    "id" TEXT NOT NULL,
    "platform" "OtaPlatform" NOT NULL,
    "eventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "organization_id" TEXT,
    "status" "OtaWebhookEventStatus" NOT NULL DEFAULT 'PROCESSING',
    "error" TEXT,
    "bookingId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "OtaWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OtaWebhookEvent_organization_id_receivedAt_idx" ON "OtaWebhookEvent"("organization_id", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OtaWebhookEvent_platform_eventId_key" ON "OtaWebhookEvent"("platform", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_organization_id_source_externalRef_key" ON "Booking"("organization_id", "source", "externalRef");

-- CreateIndex
CREATE UNIQUE INDEX "OtaSync_platform_externalId_key" ON "OtaSync"("platform", "externalId");

