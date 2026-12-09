CREATE TYPE "Appearance" AS ENUM ('LIGHT', 'DARK');

ALTER TABLE "User"
ADD COLUMN "appearance" "Appearance" NOT NULL DEFAULT 'LIGHT';
