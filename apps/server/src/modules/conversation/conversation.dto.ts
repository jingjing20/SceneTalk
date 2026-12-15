import { z } from 'zod';
export {
  AUDIO_UPLOAD_MULTER_LIMIT_BYTES,
  isSupportedAudioFile,
  MAX_AUDIO_BYTES,
  UploadedAudioFile,
} from '../../ai/speech-transcription.service';

export const DEFAULT_MAX_TURNS = 8;
export const EXAM_MAX_HINTS = 1;
export const SCENARIO_EXAM_MIN_TURNS = 8;
export const SCENARIO_EXAM_MAX_TURNS = 12;

export const lessonConversationModeSchema = z.enum(['practice', 'lesson_exam']);

export const createConversationSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
  forceNew: z.boolean().optional().default(false),
  mode: lessonConversationModeSchema.optional().default('practice'),
});

export const createScenarioExamSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
  forceNew: z.boolean().optional().default(false),
});

const revealedTurnIdsSchema = z
  .array(z.string().uuid('turnId must be a valid UUID'))
  .max(30)
  .optional()
  .default([]);

export const submitTurnSchema = z.object({
  textEn: z
    .string()
    .trim()
    .min(2, '发言内容至少需要 2 个字符')
    .max(500, '发言内容不能超过 500 个字符'),
  inputMode: z.enum(['voice', 'text']),
  assistanceLevel: z.enum(['none', 'hint', 'full_reference']),
  sttDurationMs: z.number().int().min(0).max(120_000).optional(),
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
  revealedTranscriptTurnIds: revealedTurnIdsSchema,
  revealedTranslationTurnIds: revealedTurnIdsSchema,
});

export const finishConversationSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
  revealedTranscriptTurnIds: revealedTurnIdsSchema,
  revealedTranslationTurnIds: revealedTurnIdsSchema,
});
