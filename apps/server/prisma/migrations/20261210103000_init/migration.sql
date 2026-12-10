-- CreateEnum
CREATE TYPE "LearningPathStatus" AS ENUM ('pending', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "LessonMaterialStatus" AS ENUM ('pending', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "KnowledgeKind" AS ENUM ('expression', 'listening_intent');

-- CreateEnum
CREATE TYPE "KnowledgeUsageSlot" AS ENUM ('phrase', 'sentence', 'pattern');

-- CreateEnum
CREATE TYPE "KnowledgeMasteryState" AS ENUM ('unseen', 'exposed', 'assisted', 'independent', 'retained');

-- CreateEnum
CREATE TYPE "LessonExpressionRole" AS ENUM ('speaking', 'listening');

-- CreateEnum
CREATE TYPE "LessonProgressStatus" AS ENUM ('not_started', 'in_progress', 'completed');

-- CreateEnum
CREATE TYPE "LessonSection" AS ENUM ('overview', 'expressions', 'listening', 'dialogue');

-- CreateEnum
CREATE TYPE "EvidenceSourceType" AS ENUM ('practice', 'conversation', 'review');

-- CreateEnum
CREATE TYPE "AssistanceLevel" AS ENUM ('none', 'hint', 'full_reference');

-- CreateEnum
CREATE TYPE "EvidenceOutcome" AS ENUM ('pass', 'partial', 'fail');

-- CreateEnum
CREATE TYPE "ErrorCategory" AS ENUM ('grammar', 'word_choice', 'chinglish', 'missing_info', 'tone');

-- CreateEnum
CREATE TYPE "ConversationSessionMode" AS ENUM ('practice', 'lesson_exam', 'scenario_exam');

-- CreateEnum
CREATE TYPE "ConversationSessionStatus" AS ENUM ('active', 'completed', 'abandoned');

-- CreateEnum
CREATE TYPE "ConversationSpeaker" AS ENUM ('assistant', 'user');

-- CreateEnum
CREATE TYPE "ConversationInputMode" AS ENUM ('voice', 'text');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "self_assessed_level" TEXT NOT NULL DEFAULT 'beginner',
    "learning_goal" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scenarios" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "raw_input" TEXT NOT NULL,
    "preset_code" TEXT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_paths" (
    "id" UUID NOT NULL,
    "scenario_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "LearningPathStatus" NOT NULL DEFAULT 'pending',
    "assumptions_json" JSONB NOT NULL DEFAULT '[]',
    "user_feedback" TEXT,
    "failure_code" TEXT,
    "failure_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "learning_paths_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_modules" (
    "id" UUID NOT NULL,
    "path_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "learning_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" UUID NOT NULL,
    "path_id" UUID NOT NULL,
    "module_id" UUID,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "preview_expressions_json" JSONB NOT NULL DEFAULT '[]',
    "sort_order" INTEGER NOT NULL,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_tasks" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "goal_description" TEXT NOT NULL,
    "success_criteria" TEXT NOT NULL,

    CONSTRAINT "communication_tasks_pkey" PRIMARY KEY ("id")
);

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
    "kind" "KnowledgeKind" NOT NULL DEFAULT 'expression',
    "expression" TEXT NOT NULL,
    "normalized_text" TEXT NOT NULL,
    "usage_slot" "KnowledgeUsageSlot" NOT NULL,
    "meaning_zh" TEXT NOT NULL,
    "usage_note" TEXT NOT NULL,
    "example_en" TEXT NOT NULL,
    "example_zh" TEXT NOT NULL,
    "listening_json" JSONB,
    "mastery_state" "KnowledgeMasteryState" NOT NULL DEFAULT 'unseen',
    "last_reviewed_at" TIMESTAMPTZ(6),
    "next_review_at" TIMESTAMPTZ(6),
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

-- CreateTable
CREATE TABLE "evidence_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID,
    "communication_task_id" UUID,
    "knowledge_item_id" UUID,
    "conversation_session_id" UUID,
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
CREATE TABLE "conversation_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "mode" "ConversationSessionMode" NOT NULL DEFAULT 'practice',
    "scenario_id" UUID,
    "learning_path_id" UUID,
    "lesson_id" UUID,
    "communication_task_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "status" "ConversationSessionStatus" NOT NULL DEFAULT 'active',
    "partner_role" TEXT NOT NULL,
    "scene_context_zh" TEXT NOT NULL,
    "max_turns" INTEGER NOT NULL DEFAULT 8,
    "turn_count" INTEGER NOT NULL DEFAULT 0,
    "hint_count" INTEGER NOT NULL DEFAULT 0,
    "max_hints" INTEGER,
    "passed" BOOLEAN,
    "highest_assistance_level" "AssistanceLevel" NOT NULL DEFAULT 'none',
    "summary_feedback_json" JSONB,
    "evidence_id" UUID,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "conversation_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_turns" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "turn_index" INTEGER NOT NULL,
    "speaker" "ConversationSpeaker" NOT NULL,
    "text_en" TEXT NOT NULL,
    "translation_zh" TEXT,
    "input_mode" "ConversationInputMode",
    "assistance_level" "AssistanceLevel",
    "idempotency_key" TEXT,
    "stt_duration_ms" INTEGER,
    "coach_hint_json" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_turns_pkey" PRIMARY KEY ("id")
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
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_user_id_key" ON "user_profiles"("user_id");

-- CreateIndex
CREATE INDEX "scenarios_user_id_updated_at_idx" ON "scenarios"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "scenarios_user_id_archived_at_updated_at_idx" ON "scenarios"("user_id", "archived_at", "updated_at");

-- CreateIndex
CREATE INDEX "learning_paths_user_id_idempotency_key_idx" ON "learning_paths"("user_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "learning_paths_scenario_id_version_idx" ON "learning_paths"("scenario_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "learning_paths_user_id_scenario_id_idempotency_key_key" ON "learning_paths"("user_id", "scenario_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "learning_modules_path_id_sort_order_idx" ON "learning_modules"("path_id", "sort_order");

-- CreateIndex
CREATE INDEX "lessons_path_id_sort_order_idx" ON "lessons"("path_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "communication_tasks_lesson_id_key" ON "communication_tasks"("lesson_id");

-- CreateIndex
CREATE INDEX "lesson_materials_lesson_id_version_idx" ON "lesson_materials"("lesson_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_materials_user_id_lesson_id_idempotency_key_key" ON "lesson_materials"("user_id", "lesson_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "knowledge_items_user_id_mastery_state_idx" ON "knowledge_items"("user_id", "mastery_state");

-- CreateIndex
CREATE INDEX "knowledge_items_user_id_kind_mastery_state_idx" ON "knowledge_items"("user_id", "kind", "mastery_state");

-- CreateIndex
CREATE INDEX "knowledge_items_user_id_next_review_at_idx" ON "knowledge_items"("user_id", "next_review_at");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_items_user_id_kind_normalized_text_usage_slot_key" ON "knowledge_items"("user_id", "kind", "normalized_text", "usage_slot");

-- CreateIndex
CREATE INDEX "lesson_knowledge_items_lesson_id_sort_order_idx" ON "lesson_knowledge_items"("lesson_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_knowledge_items_material_id_knowledge_item_id_key" ON "lesson_knowledge_items"("material_id", "knowledge_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_progress_user_id_lesson_id_key" ON "lesson_progress"("user_id", "lesson_id");

-- CreateIndex
CREATE INDEX "evidence_records_user_id_knowledge_item_id_created_at_idx" ON "evidence_records"("user_id", "knowledge_item_id", "created_at");

-- CreateIndex
CREATE INDEX "evidence_records_user_id_lesson_id_created_at_idx" ON "evidence_records"("user_id", "lesson_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "evidence_records_user_id_conversation_session_id_idempotenc_key" ON "evidence_records"("user_id", "conversation_session_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "evidence_records_user_id_knowledge_item_id_source_type_idem_key" ON "evidence_records"("user_id", "knowledge_item_id", "source_type", "idempotency_key");

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_lesson_id_created_at_idx" ON "conversation_sessions"("user_id", "lesson_id", "created_at");

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_lesson_id_mode_created_at_idx" ON "conversation_sessions"("user_id", "lesson_id", "mode", "created_at");

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_scenario_id_mode_created_at_idx" ON "conversation_sessions"("user_id", "scenario_id", "mode", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_sessions_user_id_lesson_id_idempotency_key_key" ON "conversation_sessions"("user_id", "lesson_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_sessions_user_id_scenario_id_mode_idempotency__key" ON "conversation_sessions"("user_id", "scenario_id", "mode", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_turns_session_id_turn_index_key" ON "conversation_turns"("session_id", "turn_index");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_turns_session_id_idempotency_key_key" ON "conversation_turns"("session_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "error_records_user_id_created_at_idx" ON "error_records"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_paths" ADD CONSTRAINT "learning_paths_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_paths" ADD CONSTRAINT "learning_paths_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_modules" ADD CONSTRAINT "learning_modules_path_id_fkey" FOREIGN KEY ("path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_path_id_fkey" FOREIGN KEY ("path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_tasks" ADD CONSTRAINT "communication_tasks_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_communication_task_id_fkey" FOREIGN KEY ("communication_task_id") REFERENCES "communication_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_knowledge_item_id_fkey" FOREIGN KEY ("knowledge_item_id") REFERENCES "knowledge_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_conversation_session_id_fkey" FOREIGN KEY ("conversation_session_id") REFERENCES "conversation_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_learning_path_id_fkey" FOREIGN KEY ("learning_path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_communication_task_id_fkey" FOREIGN KEY ("communication_task_id") REFERENCES "communication_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "conversation_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_evidence_id_fkey" FOREIGN KEY ("evidence_id") REFERENCES "evidence_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "error_records" ADD CONSTRAINT "error_records_knowledge_item_id_fkey" FOREIGN KEY ("knowledge_item_id") REFERENCES "knowledge_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

