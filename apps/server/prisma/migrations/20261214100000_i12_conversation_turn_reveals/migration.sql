-- Add monotonic listening support telemetry columns to conversation_turns (I12)
ALTER TABLE "conversation_turns"
  ADD COLUMN "transcript_revealed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "translation_revealed" BOOLEAN NOT NULL DEFAULT false;
