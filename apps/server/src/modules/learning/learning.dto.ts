import { z } from 'zod';

export const generateMaterialSchema = z.object({
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
  forceRegenerate: z.boolean().optional().default(false),
});

export const updateProgressSchema = z.object({
  status: z.enum(['not_started', 'in_progress']).optional(),
  lastSection: z.enum(['overview', 'expressions', 'listening', 'dialogue']).optional(),
  checkedItemIds: z.array(z.string().uuid('Invalid knowledge item id')).max(30).optional(),
});

export const submitListeningCheckSchema = z.object({
  knowledgeItemId: z.string().uuid('Invalid knowledge item id'),
  variantId: z.string().trim().min(1, 'variantId is required').max(16),
  selectedOptionId: z.enum(['a', 'b', 'c', 'd']),
  usedAssistance: z.boolean(),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
});

export const shadowingCheckSchema = z.object({
  targetText: z
    .string()
    .trim()
    .min(1, '请提供需要跟读的目标英文句')
    .max(300, '目标英文句不能超过 300 个字符')
    .refine((val) => /[A-Za-z]/.test(val), '目标句必须包含英文内容'),
});

export type GenerateMaterialDto = z.infer<typeof generateMaterialSchema>;
export type UpdateProgressDto = z.infer<typeof updateProgressSchema>;
export type SubmitListeningCheckDto = z.infer<typeof submitListeningCheckSchema>;
export type ShadowingCheckDto = z.infer<typeof shadowingCheckSchema>;
