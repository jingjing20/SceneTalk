import { z } from 'zod';

export const submitReviewAttemptSchema = z.object({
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

export type SubmitReviewAttemptDto = z.infer<typeof submitReviewAttemptSchema>;
