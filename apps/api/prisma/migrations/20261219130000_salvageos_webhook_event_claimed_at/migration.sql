-- When a runner claimed the event, so a crashed claim can be released.
ALTER TABLE "SalvageOsWebhookEvent" ADD COLUMN IF NOT EXISTS "claimedAt" TIMESTAMP(3);
