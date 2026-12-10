-- Normalised phone key for exact duplicate detection ("0300-1112233" == "+92 300 1112233").
ALTER TABLE "Lead" ADD COLUMN "phoneKey" TEXT;

-- Backfill existing leads: last 10 digits when there are at least 7 digits.
UPDATE "Lead"
SET "phoneKey" = RIGHT(regexp_replace("phone", '\D', '', 'g'), 10)
WHERE length(regexp_replace("phone", '\D', '', 'g')) >= 7;

CREATE INDEX "Lead_agencyId_phoneKey_idx" ON "Lead"("agencyId", "phoneKey");
