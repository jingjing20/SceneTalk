-- CreateEnum
CREATE TYPE "ConversationSessionStatus" AS ENUM ('active', 'completed', 'abandoned');

-- CreateEnum
CREATE TYPE "ConversationSpeaker" AS ENUM ('assistant', 'user');

-- CreateEnum
CREATE TYPE "ConversationInputMode" AS ENUM ('voice', 'text');

-- AlterTable
ALTER TABLE "evidence_records" ADD COLUMN     "conversation_session_id" UUID;

-- CreateTable
CREATE TABLE "conversation_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "communication_task_id" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "ConversationSessionStatus" NOT NULL DEFAULT 'active',
    "partner_role" TEXT NOT NULL,
    "scene_context_zh" TEXT NOT NULL,
    "max_turns" INTEGER NOT NULL DEFAULT 8,
    "turn_count" INTEGER NOT NULL DEFAULT 0,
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

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_lesson_id_created_at_idx" ON "conversation_sessions"("user_id", "lesson_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_sessions_user_id_lesson_id_idempotency_key_key" ON "conversation_sessions"("user_id", "lesson_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_turns_session_id_turn_index_key" ON "conversation_turns"("session_id", "turn_index");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_turns_session_id_idempotency_key_key" ON "conversation_turns"("session_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "evidence_records_user_id_conversation_session_id_idempotenc_key" ON "evidence_records"("user_id", "conversation_session_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_conversation_session_id_fkey" FOREIGN KEY ("conversation_session_id") REFERENCES "conversation_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_communication_task_id_fkey" FOREIGN KEY ("communication_task_id") REFERENCES "communication_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_turns" ADD CONSTRAINT "conversation_turns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "conversation_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

