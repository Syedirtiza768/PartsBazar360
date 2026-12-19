-- Who owns Inventory.quantity. FEED rows keep today's behaviour; SALVAGEOS rows
-- are set only by SalvageOS inventory.updated events and are skipped by the feed.
ALTER TABLE "Inventory" ADD COLUMN IF NOT EXISTS "quantitySource" TEXT NOT NULL DEFAULT 'FEED';
ALTER TABLE "Inventory" ADD COLUMN IF NOT EXISTS "quantitySourceAt" TIMESTAMP(3);
