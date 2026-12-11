-- AlterTable
ALTER TABLE "user_profiles" ADD COLUMN     "daily_review_limit" INTEGER NOT NULL DEFAULT 15;

-- CreateIndex
CREATE INDEX "evidence_records_user_id_created_at_idx" ON "evidence_records"("user_id", "created_at");
