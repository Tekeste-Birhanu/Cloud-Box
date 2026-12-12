CREATE TABLE "StorageCleanup" (
    "id" UUID NOT NULL,
    "objectKey" VARCHAR(1024) NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "availableAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorageCleanup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StorageCleanup_sizeBytes_check" CHECK ("sizeBytes" >= 0)
);

CREATE UNIQUE INDEX "StorageCleanup_objectKey_key" ON "StorageCleanup"("objectKey");
CREATE INDEX "StorageCleanup_availableAt_createdAt_idx" ON "StorageCleanup"("availableAt", "createdAt");
