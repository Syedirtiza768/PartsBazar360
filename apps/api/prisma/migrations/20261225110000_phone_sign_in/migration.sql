-- Sign-in by mobile number and a texted code.
-- Additive: one new table and one new nullable column.
CREATE TABLE IF NOT EXISTS "SignInChallenge" (
    "id" TEXT NOT NULL,
    "phoneNormalized" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),
    "deliveryStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "requestIpHash" TEXT,
    "deviceHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignInChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SignInChallenge_phoneNormalized_createdAt_idx" ON "SignInChallenge"("phoneNormalized", "createdAt");
CREATE INDEX IF NOT EXISTS "SignInChallenge_requestIpHash_createdAt_idx" ON "SignInChallenge"("requestIpHash", "createdAt");

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneProvenAt" TIMESTAMP(3);

-- An account whose number was confirmed by a code at checkout has proved it.
-- Accounts made while the checkout code was switched off have not, and stay
-- null: their password is retired the first time the number's holder signs in
-- by code (see PhoneSignInService).
UPDATE "User" u
SET "phoneProvenAt" = CURRENT_TIMESTAMP
WHERE u."phoneProvenAt" IS NULL
  AND u."phone" IS NOT NULL
  AND u."customerId" IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM "CheckoutSession" s
    JOIN "CheckoutEvent" e ON e."checkoutSessionId" = s."id"
    WHERE s."customerId" = u."customerId" AND e."name" = 'otp_verified'
  );
