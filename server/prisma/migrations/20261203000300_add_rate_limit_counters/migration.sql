CREATE TABLE "RateLimitCounter" (
  "scope" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "hits" INTEGER NOT NULL DEFAULT 0 CHECK ("hits" >= 0),
  "resetAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "RateLimitCounter_pkey" PRIMARY KEY ("scope", "key")
);

CREATE INDEX "RateLimitCounter_resetAt_idx" ON "RateLimitCounter"("resetAt");
