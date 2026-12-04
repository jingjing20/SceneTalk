import { z } from 'zod';

export const generatePracticeSchema = z.object({
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
  forceRegenerate: z.boolean().optional().default(false),
});

export const submitAttemptSchema = z.object({
  userAnswer: z
    .string()
    .trim()
    .min(2, 'Answer must be at least 2 characters')
    .max(400, 'Answer must be at most 400 characters'),
  assistanceLevel: z.enum(['none', 'hint', 'full_reference']),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
});

export type GeneratePracticeDto = z.infer<typeof generatePracticeSchema>;
export type SubmitAttemptDto = z.infer<typeof submitAttemptSchema>;
