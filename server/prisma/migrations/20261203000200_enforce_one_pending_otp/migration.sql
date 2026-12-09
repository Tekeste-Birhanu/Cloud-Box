WITH ranked_pending_codes AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "userId", "purpose"
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS rank
  FROM "OneTimeCode"
  WHERE "status" = 'PENDING'
)
UPDATE "OneTimeCode" AS code
SET "status" = 'REVOKED'
FROM ranked_pending_codes AS ranked
WHERE code."id" = ranked."id"
  AND ranked.rank > 1;

CREATE UNIQUE INDEX IF NOT EXISTS "OneTimeCode_one_pending_per_purpose_key"
ON "OneTimeCode"("userId", "purpose")
WHERE "status" = 'PENDING';
