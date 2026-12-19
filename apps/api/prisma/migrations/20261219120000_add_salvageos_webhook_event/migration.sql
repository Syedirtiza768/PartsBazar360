-- Inbound SalvageOS webhook log. Unique eventId makes a redelivery a no-op.
CREATE TABLE IF NOT EXISTS "SalvageOsWebhookEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "lastError" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "SalvageOsWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SalvageOsWebhookEvent_eventId_key" ON "SalvageOsWebhookEvent"("eventId");
CREATE INDEX IF NOT EXISTS "SalvageOsWebhookEvent_status_receivedAt_idx" ON "SalvageOsWebhookEvent"("status", "receivedAt");
