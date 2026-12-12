import { listeningAssistanceFields, normalizeListeningAssistance } from '../learning/learning.dto';
import { z } from 'zod';
import {
  DEFAULT_TZ_OFFSET_MINUTES,
  MAX_TZ_OFFSET_MINUTES,
  MIN_TZ_OFFSET_MINUTES,
} from './mastery-rules';

export const reviewTzQuerySchema = z.object({
  tzOffsetMinutes: z
    .preprocess((val) => {
      if (val === undefined || val === null || val === '') {
        return DEFAULT_TZ_OFFSET_MINUTES;
      }
      if (typeof val === 'number') {
        return val;
      }
      if (typeof val === 'string' && /^-?\d+$/.test(val.trim())) {
        return Number(val.trim());
      }
      return val;
    }, z.number().int().min(MIN_TZ_OFFSET_MINUTES).max(MAX_TZ_OFFSET_MINUTES))
    .default(DEFAULT_TZ_OFFSET_MINUTES),
});

export const submitReviewAttemptSchema = z.object({
  reviewMode: z.enum(['blind', 'drill']).optional(),
  itemType: z.enum(['speaking_recall', 'listening_response']),
  promptZh: z.string().trim().min(4).max(300),
  partnerLineEn: z.string().trim().max(300).nullable().optional().default(null),
  referenceAnswerEn: z.string().trim().min(2).max(300),
  userAnswer: z
    .string()
    .trim()
    .min(2, '回答内容至少需要 2 个字符')
    .max(400, '回答内容不能超过 400 个字符'),
  assistanceLevel: z.enum(['none', 'hint', 'full_reference']),
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
});

export const submitListeningReviewAttemptSchema = z.object({
  answerType: z.literal('listening_choice'),
  variantId: z.string().trim().min(1, 'variantId is required').max(16),
  selectedOptionId: z.enum(['a', 'b', 'c', 'd']),
  reviewMode: z.enum(['blind', 'drill']).optional(),
  ...listeningAssistanceFields,
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
}).transform(normalizeListeningAssistance);

export type SubmitReviewAttemptDto = z.infer<typeof submitReviewAttemptSchema>;
export type SubmitListeningReviewAttemptDto = z.infer<
  typeof submitListeningReviewAttemptSchema
>;
