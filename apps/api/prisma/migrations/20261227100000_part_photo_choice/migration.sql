-- What the photo grading found for listings with a weak first photo (grade-browse-rank.cli.ts).
CREATE TABLE IF NOT EXISTS "PartPhotoChoice" (
  "canonicalPartId" TEXT NOT NULL,
  "coverUrl" TEXT,
  "frontUrl" TEXT,
  "reason" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PartPhotoChoice_pkey" PRIMARY KEY ("canonicalPartId")
);
