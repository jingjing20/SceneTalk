CREATE TYPE "ReviewMode" AS ENUM ('blind', 'drill');

ALTER TABLE "evidence_records"
    ADD COLUMN "review_mode" "ReviewMode",
    ADD COLUMN "target_demonstrated" BOOLEAN;
