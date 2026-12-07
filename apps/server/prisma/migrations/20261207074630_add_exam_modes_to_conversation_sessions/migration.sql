-- CreateEnum
CREATE TYPE "ConversationSessionMode" AS ENUM ('practice', 'lesson_exam', 'scenario_exam');

-- AlterTable
ALTER TABLE "conversation_sessions" ADD COLUMN     "hint_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "learning_path_id" UUID,
ADD COLUMN     "max_hints" INTEGER,
ADD COLUMN     "mode" "ConversationSessionMode" NOT NULL DEFAULT 'practice',
ADD COLUMN     "passed" BOOLEAN,
ADD COLUMN     "scenario_id" UUID,
ALTER COLUMN "lesson_id" DROP NOT NULL,
ALTER COLUMN "communication_task_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_lesson_id_mode_created_at_idx" ON "conversation_sessions"("user_id", "lesson_id", "mode", "created_at");

-- CreateIndex
CREATE INDEX "conversation_sessions_user_id_scenario_id_mode_created_at_idx" ON "conversation_sessions"("user_id", "scenario_id", "mode", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_sessions_user_id_scenario_id_mode_idempotency__key" ON "conversation_sessions"("user_id", "scenario_id", "mode", "idempotency_key");

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_sessions" ADD CONSTRAINT "conversation_sessions_learning_path_id_fkey" FOREIGN KEY ("learning_path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;

