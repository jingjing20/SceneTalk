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
  status: z.enum(['not_started', 'in_progress', 'completed']).optional(),
  lastSection: z.enum(['overview', 'expressions', 'dialogue']).optional(),
  checkedItemIds: z.array(z.string().uuid('Invalid knowledge item id')).max(30).optional(),
});

export type GenerateMaterialDto = z.infer<typeof generateMaterialSchema>;
export type UpdateProgressDto = z.infer<typeof updateProgressSchema>;
