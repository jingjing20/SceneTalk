-- CreateEnum
CREATE TYPE "LessonMaterialStatus" AS ENUM ('pending', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "KnowledgeUsageSlot" AS ENUM ('phrase', 'sentence', 'pattern');

-- CreateEnum
CREATE TYPE "KnowledgeMasteryState" AS ENUM ('unseen', 'exposed', 'assisted', 'independent', 'retained');

-- CreateEnum
CREATE TYPE "LessonExpressionRole" AS ENUM ('speaking', 'listening');

-- CreateEnum
CREATE TYPE "LessonProgressStatus" AS ENUM ('not_started', 'in_progress', 'completed');

-- CreateEnum
CREATE TYPE "LessonSection" AS ENUM ('overview', 'expressions', 'dialogue');

-- CreateTable
CREATE TABLE "lesson_materials" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "LessonMaterialStatus" NOT NULL DEFAULT 'pending',
    "content_json" JSONB,
    "failure_code" TEXT,
    "failure_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lesson_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "expression" TEXT NOT NULL,
    "normalized_text" TEXT NOT NULL,
    "usage_slot" "KnowledgeUsageSlot" NOT NULL,
    "meaning_zh" TEXT NOT NULL,
    "usage_note" TEXT NOT NULL,
    "example_en" TEXT NOT NULL,
    "example_zh" TEXT NOT NULL,
    "mastery_state" "KnowledgeMasteryState" NOT NULL DEFAULT 'unseen',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "knowledge_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_knowledge_items" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "knowledge_item_id" UUID NOT NULL,
    "group_title" TEXT NOT NULL,
    "role" "LessonExpressionRole" NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "lesson_knowledge_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "status" "LessonProgressStatus" NOT NULL DEFAULT 'not_started',
    "last_section" "LessonSection" NOT NULL DEFAULT 'expressions',
    "checked_item_ids_json" JSONB NOT NULL DEFAULT '[]',
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lesson_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lesson_materials_lesson_id_version_idx" ON "lesson_materials"("lesson_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_materials_user_id_lesson_id_idempotency_key_key" ON "lesson_materials"("user_id", "lesson_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "knowledge_items_user_id_mastery_state_idx" ON "knowledge_items"("user_id", "mastery_state");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_items_user_id_normalized_text_usage_slot_key" ON "knowledge_items"("user_id", "normalized_text", "usage_slot");

-- CreateIndex
CREATE INDEX "lesson_knowledge_items_lesson_id_sort_order_idx" ON "lesson_knowledge_items"("lesson_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_knowledge_items_material_id_knowledge_item_id_key" ON "lesson_knowledge_items"("material_id", "knowledge_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_progress_user_id_lesson_id_key" ON "lesson_progress"("user_id", "lesson_id");

-- AddForeignKey
ALTER TABLE "lesson_materials" ADD CONSTRAINT "lesson_materials_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_materials" ADD CONSTRAINT "lesson_materials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_items" ADD CONSTRAINT "knowledge_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_knowledge_items" ADD CONSTRAINT "lesson_knowledge_items_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_knowledge_items" ADD CONSTRAINT "lesson_knowledge_items_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "lesson_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_knowledge_items" ADD CONSTRAINT "lesson_knowledge_items_knowledge_item_id_fkey" FOREIGN KEY ("knowledge_item_id") REFERENCES "knowledge_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
