-- Photos a listing may not show, with the reason (photo-block.service.ts). Additive.
CREATE TABLE IF NOT EXISTS "PhotoBlock" (
  "photoKey" TEXT NOT NULL,
  "canonicalPartId" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'BLOCKED',
  "reason" TEXT NOT NULL,
  "detail" TEXT,
  "source" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" TEXT,
  CONSTRAINT "PhotoBlock_pkey" PRIMARY KEY ("photoKey", "canonicalPartId")
);
CREATE INDEX IF NOT EXISTS "PhotoBlock_canonicalPartId_idx" ON "PhotoBlock"("canonicalPartId");
CREATE INDEX IF NOT EXISTS "PhotoBlock_reason_status_idx" ON "PhotoBlock"("reason", "status");
