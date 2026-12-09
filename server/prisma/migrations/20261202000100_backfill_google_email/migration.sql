UPDATE "User"
SET "googleEmail" = "email"
WHERE "googleSubject" IS NOT NULL
  AND "passwordHash" IS NULL
  AND "googleEmail" IS NULL;
