-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "DriveItemKind" AS ENUM ('FILE', 'FOLDER');

-- CreateEnum
CREATE TYPE "OneTimeCodePurpose" AS ENUM ('PASSWORD_RESET', 'ACCOUNT_DELETION');

-- CreateEnum
CREATE TYPE "OneTimeCodeStatus" AS ENUM ('PENDING', 'CONSUMED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "UploadReservationStatus" AS ENUM ('ACTIVE', 'STREAMING', 'STAGED', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "passwordHash" VARCHAR(255),
    "googleSubject" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveItem" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "parentId" UUID,
    "name" VARCHAR(255) NOT NULL,
    "nameKey" VARCHAR(255) NOT NULL,
    "kind" "DriveItemKind" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "trashedAt" TIMESTAMPTZ(6),
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "DriveItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FileContent" (
    "itemId" UUID NOT NULL,
    "mimeType" VARCHAR(255) NOT NULL,
    "objectKey" VARCHAR(1024) NOT NULL,
    "sizeBytes" BIGINT NOT NULL,

    CONSTRAINT "FileContent_pkey" PRIMARY KEY ("itemId")
);

-- CreateTable
CREATE TABLE "OneTimeCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" "OneTimeCodePurpose" NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "status" "OneTimeCodeStatus" NOT NULL DEFAULT 'PENDING',
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OneTimeCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UploadReservation" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "parentId" UUID NOT NULL,
    "replaceItemId" UUID,
    "fileName" VARCHAR(255) NOT NULL,
    "nameKey" VARCHAR(255) NOT NULL,
    "declaredMimeType" VARCHAR(255),
    "reservedBytes" BIGINT NOT NULL,
    "stagingObjectKey" VARCHAR(1024) NOT NULL,
    "uploadTokenHash" CHAR(64) NOT NULL,
    "status" "UploadReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "actualBytes" BIGINT,
    "completedAt" TIMESTAMPTZ(6),

    CONSTRAINT "UploadReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "sid" VARCHAR(255) NOT NULL,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");

-- CreateIndex
CREATE INDEX "DriveItem_ownerId_parentId_idx" ON "DriveItem"("ownerId", "parentId");

-- CreateIndex
CREATE INDEX "DriveItem_ownerId_updatedAt_idx" ON "DriveItem"("ownerId", "updatedAt");

-- CreateIndex
CREATE INDEX "DriveItem_ownerId_trashedAt_idx" ON "DriveItem"("ownerId", "trashedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveItem_ownerId_id_key" ON "DriveItem"("ownerId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DriveItem_active_root_name_key" ON "DriveItem"("ownerId", "nameKey") WHERE ("parentId" IS NULL AND "trashedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "DriveItem_active_child_name_key" ON "DriveItem"("ownerId", "parentId", "nameKey") WHERE ("parentId" IS NOT NULL AND "trashedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "FileContent_objectKey_key" ON "FileContent"("objectKey");

-- CreateIndex
CREATE INDEX "OneTimeCode_userId_purpose_expiresAt_idx" ON "OneTimeCode"("userId", "purpose", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "OneTimeCode_one_pending_per_purpose_key" ON "OneTimeCode"("userId", "purpose") WHERE ("status" = 'PENDING');

-- CreateIndex
CREATE UNIQUE INDEX "UploadReservation_stagingObjectKey_key" ON "UploadReservation"("stagingObjectKey");

-- CreateIndex
CREATE UNIQUE INDEX "UploadReservation_uploadTokenHash_key" ON "UploadReservation"("uploadTokenHash");

-- CreateIndex
CREATE INDEX "UploadReservation_user_status_expiresAt_idx" ON "UploadReservation"("userId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "UploadReservation_status_expiresAt_idx" ON "UploadReservation"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "UploadReservation_one_live_replacement_key" ON "UploadReservation"("replaceItemId") WHERE ("replaceItemId" IS NOT NULL AND "status" IN ('ACTIVE', 'STREAMING', 'STAGED'));

-- CreateIndex
CREATE INDEX "session_expire_idx" ON "session"("expire");

-- AddForeignKey
ALTER TABLE "DriveItem" ADD CONSTRAINT "DriveItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveItem" ADD CONSTRAINT "DriveItem_ownerId_parentId_fkey" FOREIGN KEY ("ownerId", "parentId") REFERENCES "DriveItem"("ownerId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileContent" ADD CONSTRAINT "FileContent_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "DriveItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneTimeCode" ADD CONSTRAINT "OneTimeCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UploadReservation" ADD CONSTRAINT "UploadReservation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UploadReservation" ADD CONSTRAINT "UploadReservation_userId_parentId_fkey" FOREIGN KEY ("userId", "parentId") REFERENCES "DriveItem"("ownerId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UploadReservation" ADD CONSTRAINT "UploadReservation_userId_replaceItemId_fkey" FOREIGN KEY ("userId", "replaceItemId") REFERENCES "DriveItem"("ownerId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep invariants that Prisma schema syntax cannot currently express.
ALTER TABLE "User"
    ADD CONSTRAINT "User_email_normalized_check" CHECK ("email" = lower("email"));

ALTER TABLE "DriveItem"
    ADD CONSTRAINT "DriveItem_name_normalized_check"
        CHECK ("name" <> '' AND "name" = btrim("name") AND "nameKey" = lower(btrim("name"))),
    ADD CONSTRAINT "DriveItem_kind_flags_check"
        CHECK (("kind" = 'FILE' AND "isPinned" = false) OR ("kind" = 'FOLDER' AND "isFavorite" = false));

ALTER TABLE "FileContent"
    ADD CONSTRAINT "FileContent_size_nonnegative_check" CHECK ("sizeBytes" >= 0);

ALTER TABLE "OneTimeCode"
    ADD CONSTRAINT "OneTimeCode_attempts_nonnegative_check" CHECK ("failedAttempts" >= 0),
    ADD CONSTRAINT "OneTimeCode_expiry_after_creation_check" CHECK ("expiresAt" > "createdAt"),
    ADD CONSTRAINT "OneTimeCode_consumed_timestamp_check"
        CHECK (("status" = 'CONSUMED') = ("consumedAt" IS NOT NULL));

ALTER TABLE "UploadReservation"
    ADD CONSTRAINT "UploadReservation_bytes_nonnegative_check"
        CHECK ("reservedBytes" >= 0 AND ("actualBytes" IS NULL OR "actualBytes" >= 0)),
    ADD CONSTRAINT "UploadReservation_expiry_after_creation_check" CHECK ("expiresAt" > "createdAt"),
    ADD CONSTRAINT "UploadReservation_staged_size_check"
        CHECK ("status" NOT IN ('STAGED', 'COMPLETED') OR ("actualBytes" IS NOT NULL AND "actualBytes" = "reservedBytes")),
    ADD CONSTRAINT "UploadReservation_completed_timestamp_check"
        CHECK (("status" = 'COMPLETED') = ("completedAt" IS NOT NULL));
