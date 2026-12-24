-- Trade desk: company details on a buyer account, and quotes made from a
-- parts list. Additive: three new tables.
CREATE TABLE IF NOT EXISTS "TradeAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "tradeLicenceNo" TEXT,
    "taxNumber" TEXT,
    "contactName" TEXT,
    "city" TEXT,
    "country" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TradeAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TradeAccount_userId_key" ON "TradeAccount"("userId");
CREATE INDEX IF NOT EXISTS "TradeAccount_status_createdAt_idx" ON "TradeAccount"("status", "createdAt");
ALTER TABLE "TradeAccount" ADD CONSTRAINT "TradeAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "Quote" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reference" TEXT,
    "vehicle" TEXT,
    "country" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Quote_number_key" ON "Quote"("number");
CREATE INDEX IF NOT EXISTS "Quote_userId_createdAt_idx" ON "Quote"("userId", "createdAt");
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "QuoteLine" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "canonicalPartId" TEXT,
    "matchedTitle" TEXT,
    "unitPrice" DOUBLE PRECISION,
    "currency" TEXT,

    CONSTRAINT "QuoteLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "QuoteLine_quoteId_position_idx" ON "QuoteLine"("quoteId", "position");
ALTER TABLE "QuoteLine" ADD CONSTRAINT "QuoteLine_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
