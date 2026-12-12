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

export const listeningAssistanceFields = {
  usedAssistance: z.boolean().optional(),
  assistanceLevel: z.enum(['none', 'hint', 'full_reference']).optional(),
};

export function normalizeListeningAssistance<T extends {
  usedAssistance?: boolean;
  assistanceLevel?: 'none' | 'hint' | 'full_reference';
}>(data: T, ctx: z.RefinementCtx) {
  if (data.assistanceLevel === undefined && data.usedAssistance === undefined) {
    ctx.addIssue({code: 'custom', message: 'assistanceLevel or usedAssistance is required'});
    return z.NEVER;
  }
  const legacy = data.usedAssistance ? 'hint' as const : 'none' as const;
  return { ...data, assistanceLevel: data.assistanceLevel ?? legacy };
}

export const submitListeningCheckSchema = z.object({
  knowledgeItemId: z.string().uuid('Invalid knowledge item id'),
  variantId: z.string().trim().min(1, 'variantId is required').max(16),
  selectedOptionId: z.enum(['a', 'b', 'c', 'd']),
  ...listeningAssistanceFields,
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
}).transform(normalizeListeningAssistance);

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
