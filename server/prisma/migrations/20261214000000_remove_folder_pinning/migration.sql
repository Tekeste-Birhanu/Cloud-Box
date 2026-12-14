ALTER TABLE "DriveItem"
    DROP CONSTRAINT "DriveItem_kind_flags_check";

ALTER TABLE "DriveItem"
    DROP COLUMN "isPinned";

ALTER TABLE "DriveItem"
    ADD CONSTRAINT "DriveItem_kind_flags_check"
        CHECK ("kind" = 'FILE' OR ("kind" = 'FOLDER' AND "isFavorite" = false));
