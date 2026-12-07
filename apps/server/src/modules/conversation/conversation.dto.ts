import { z } from 'zod';

export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_TURNS = 8;
export const EXAM_MAX_HINTS = 1;
export const SCENARIO_EXAM_MIN_TURNS = 8;
export const SCENARIO_EXAM_MAX_TURNS = 12;

const ALLOWED_AUDIO_MIME_PREFIXES = [
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/webm',
  'video/mp4',
  'video/webm',
  'application/octet-stream',
];

const ALLOWED_AUDIO_EXTENSIONS = ['.m4a', '.mp4', '.wav', '.mp3', '.webm', '.aac'];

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
});

export const finishConversationSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
});

export interface UploadedAudioFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export function isSupportedAudioFile(file: UploadedAudioFile): boolean {
  const mime = file.mimetype.toLowerCase().split(';')[0]?.trim() ?? '';
  const lowerName = file.originalname.toLowerCase();
  const hasAllowedExt = ALLOWED_AUDIO_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );

  if (mime === 'application/octet-stream') {
    return hasAllowedExt;
  }

  return (
    ALLOWED_AUDIO_MIME_PREFIXES.includes(mime) || hasAllowedExt
  );
}
