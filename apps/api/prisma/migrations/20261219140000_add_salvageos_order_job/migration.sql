-- One row per seller order sent to SalvageOS. Unique sellerOrderId = SalvageOS orderId.
CREATE TABLE IF NOT EXISTS "SalvageOsOrderJob" (
    "id" TEXT NOT NULL,
    "sellerOrderId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lastHttpStatus" INTEGER,
    "salvageOsOrderId" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalvageOsOrderJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SalvageOsOrderJob_sellerOrderId_key" ON "SalvageOsOrderJob"("sellerOrderId");
CREATE INDEX IF NOT EXISTS "SalvageOsOrderJob_status_nextAttemptAt_idx" ON "SalvageOsOrderJob"("status", "nextAttemptAt");
