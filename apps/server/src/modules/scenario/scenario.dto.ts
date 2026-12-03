import { z } from 'zod';

export const createScenarioSchema = z.object({
  rawInput: z
    .string()
    .trim()
    .min(2, 'Scenario description must be at least 2 characters')
    .max(500, 'Scenario description must be at most 500 characters'),
  presetCode: z.string().trim().min(1).max(64).nullable().optional(),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
});

export const regeneratePathSchema = z.object({
  userFeedback: z
    .string()
    .trim()
    .max(300, 'userFeedback must be at most 300 characters')
    .nullable()
    .optional(),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, 'idempotencyKey must be at least 8 characters')
    .max(128, 'idempotencyKey must be at most 128 characters'),
});

export const patchPathSchema = z.object({
  lessons: z
    .array(
      z.object({
        id: z.string().uuid('Invalid lesson id'),
        title: z.string().trim().min(1).max(80),
        sortOrder: z.number().int().min(1),
        archived: z.boolean().optional(),
      }),
    )
    .min(1, 'At least one lesson update is required'),
});

export type CreateScenarioDto = z.infer<typeof createScenarioSchema>;
export type RegeneratePathDto = z.infer<typeof regeneratePathSchema>;
export type PatchPathDto = z.infer<typeof patchPathSchema>;
