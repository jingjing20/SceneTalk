-- CreateEnum
CREATE TYPE "PracticeSetStatus" AS ENUM ('pending', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "PracticeItemType" AS ENUM ('speaking_recall', 'listening_response');

-- CreateEnum
CREATE TYPE "EvidenceSourceType" AS ENUM ('practice', 'conversation', 'review');

-- CreateEnum
CREATE TYPE "AssistanceLevel" AS ENUM ('none', 'hint', 'full_reference');

-- CreateEnum
CREATE TYPE "EvidenceOutcome" AS ENUM ('pass', 'partial', 'fail');

-- CreateEnum
CREATE TYPE "ErrorCategory" AS ENUM ('grammar', 'word_choice', 'chinglish', 'missing_info', 'tone');

-- CreateTable
CREATE TABLE "practice_sets" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "PracticeSetStatus" NOT NULL DEFAULT 'pending',
    "failure_code" TEXT,
    "failure_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "practice_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_items" (
    "id" UUID NOT NULL,
    "practice_set_id" UUID NOT NULL,
    "knowledge_item_id" UUID,
    "item_type" "PracticeItemType" NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "prompt_zh" TEXT NOT NULL,
    "partner_line_en" TEXT,
    "hint_keywords_json" JSONB NOT NULL DEFAULT '[]',
    "hint_pattern" TEXT NOT NULL,
    "reference_answer_en" TEXT NOT NULL,

    CONSTRAINT "practice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID,
    "communication_task_id" UUID,
    "knowledge_item_id" UUID,
    "practice_item_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "source_type" "EvidenceSourceType" NOT NULL,
    "assistance_level" "AssistanceLevel" NOT NULL,
    "user_answer" TEXT NOT NULL,
    "outcome" "EvidenceOutcome" NOT NULL,
    "feedback_json" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "error_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "evidence_id" UUID NOT NULL,
    "lesson_id" UUID,
    "knowledge_item_id" UUID,
    "error_category" "ErrorCategory" NOT NULL,
    "wrong_text" TEXT NOT NULL,
    "corrected_text" TEXT NOT NULL,
    "reason_zh" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "error_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "practice_sets_lesson_id_version_idx" ON "practice_sets"("lesson_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "practice_sets_user_id_lesson_id_idempotency_key_key" ON "practice_sets"("user_id", "lesson_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "practice_items_practice_set_id_sort_order_idx" ON "practice_items"("practice_set_id", "sort_order");

-- CreateIndex
CREATE INDEX "evidence_records_user_id_knowledge_item_id_created_at_idx" ON "evidence_records"("user_id", "knowledge_item_id", "created_at");

-- CreateIndex
CREATE INDEX "evidence_records_user_id_lesson_id_created_at_idx" ON "evidence_records"("user_id", "lesson_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "evidence_records_user_id_practice_item_id_idempotency_key_key" ON "evidence_records"("user_id", "practice_item_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "error_records_user_id_created_at_idx" ON "error_records"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "practice_sets" ADD CONSTRAINT "practice_sets_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sets" ADD CONSTRAINT "practice_sets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_items" ADD CONSTRAINT "practice_items_practice_set_id_fkey" FOREIGN KEY ("practice_set_id") REFERENCES "practice_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_items" ADD CONSTRAINT "practice_items_knowledge_item_id_fkey" FOREIGN KEY ("knowledge_item_id") REFERENCES "knowledge_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_communication_task_id_fkey" FOREIGN KEY ("communication_task_id") REFERENCES "communication_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_knowledge_item_id_fkey" FOREIGN KEY ("knowledge_item_id") REFERENCES "knowledge_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_practice_item_id_fkey" FOREIGN KEY ("practice_item_id") REFERENCES "practice_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_evidence_id_fkey" FOREIGN KEY ("evidence_id") REFERENCES "evidence_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_knowledge_item_id_fkey" FOREIGN KEY ("knowledge_item_id") REFERENCES "knowledge_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
