-- "Tell me when one arrives": a buyer's request to hear when a part they
-- could not find is listed. Additive: one new table.
CREATE TABLE IF NOT EXISTS "PartAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "queryKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastCheckedAt" TIMESTAMP(3),
    "lastNotifiedAt" TIMESTAMP(3),
    "notifiedCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PartAlert_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PartAlert_userId_queryKey_key" ON "PartAlert"("userId", "queryKey");
CREATE INDEX IF NOT EXISTS "PartAlert_lastCheckedAt_idx" ON "PartAlert"("lastCheckedAt");

ALTER TABLE "PartAlert" ADD CONSTRAINT "PartAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
