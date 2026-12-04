-- AlterTable
ALTER TABLE "knowledge_items" ADD COLUMN     "last_reviewed_at" TIMESTAMPTZ(6),
ADD COLUMN     "next_review_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE UNIQUE INDEX "evidence_records_user_id_knowledge_item_id_source_type_idem_key" ON "evidence_records"("user_id", "knowledge_item_id", "source_type", "idempotency_key");

-- CreateIndex
CREATE INDEX "knowledge_items_user_id_next_review_at_idx" ON "knowledge_items"("user_id", "next_review_at");

