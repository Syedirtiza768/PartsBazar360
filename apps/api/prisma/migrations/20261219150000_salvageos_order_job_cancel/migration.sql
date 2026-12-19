-- Tracks cancelling an order in SalvageOS after it was cancelled or refunded here.
ALTER TABLE "SalvageOsOrderJob" ADD COLUMN IF NOT EXISTS "cancelStatus" TEXT;
ALTER TABLE "SalvageOsOrderJob" ADD COLUMN IF NOT EXISTS "cancelAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SalvageOsOrderJob" ADD COLUMN IF NOT EXISTS "cancelError" TEXT;
ALTER TABLE "SalvageOsOrderJob" ADD COLUMN IF NOT EXISTS "cancelNextAttemptAt" TIMESTAMP(3);
ALTER TABLE "SalvageOsOrderJob" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "SalvageOsOrderJob_cancelStatus_cancelNextAttemptAt_idx" ON "SalvageOsOrderJob"("cancelStatus", "cancelNextAttemptAt");
