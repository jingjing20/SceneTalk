-- AlterTable
ALTER TABLE "scenarios" ADD COLUMN     "archived_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "scenarios_user_id_archived_at_updated_at_idx" ON "scenarios"("user_id", "archived_at", "updated_at");
