-- Parts a signed-in buyer saved, so the list follows the account to another
-- device. Additive: no existing table or row changes.
CREATE TABLE IF NOT EXISTS "SavedPart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "canonicalPartId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedPart_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SavedPart_userId_canonicalPartId_key" ON "SavedPart"("userId", "canonicalPartId");
CREATE INDEX IF NOT EXISTS "SavedPart_userId_createdAt_idx" ON "SavedPart"("userId", "createdAt");

ALTER TABLE "SavedPart" ADD CONSTRAINT "SavedPart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedPart" ADD CONSTRAINT "SavedPart_canonicalPartId_fkey" FOREIGN KEY ("canonicalPartId") REFERENCES "CanonicalPart"("id") ON DELETE CASCADE ON UPDATE CASCADE;
