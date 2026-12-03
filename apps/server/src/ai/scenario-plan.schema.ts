import { z } from 'zod';

const ENGLISH_LETTER_REGEX = /[A-Za-z]/;

const modulePlanSchema = z.object({
  tempKey: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(60),
  sortOrder: z.number().int().min(1),
});

const communicationTaskPlanSchema = z.object({
  goalDescription: z.string().trim().min(1).max(300),
  successCriteria: z.string().trim().min(1).max(300),
});

const lessonPlanSchema = z.object({
  moduleTempKey: z.string().trim().min(1).max(40).nullable(),
  title: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(240),
  sortOrder: z.number().int().min(1),
  communicationTask: communicationTaskPlanSchema,
  previewExpressions: z
    .array(
      z
        .string()
        .trim()
        .min(2)
        .max(120)
        .refine((val) => ENGLISH_LETTER_REGEX.test(val), {
          message: 'Preview expression must contain English text',
        }),
    )
    .min(2)
    .max(5),
});

export const scenarioPlanOutputSchema = z
  .object({
    scenarioTitle: z.string().trim().min(2).max(40),
    complexity: z.enum(['simple', 'complex']),
    assumptions: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
    modules: z.array(modulePlanSchema),
    lessons: z.array(lessonPlanSchema).min(2).max(10),
  })
  .superRefine((data, ctx) => {
    if (data.complexity === 'simple') {
      if (data.modules.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['modules'],
          message: 'Simple scenarios must have an empty modules array',
        });
      }
      data.lessons.forEach((lesson, index) => {
        if (lesson.moduleTempKey !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['lessons', index, 'moduleTempKey'],
            message: 'Simple scenario lessons must have moduleTempKey = null',
          });
        }
      });
      return;
    }

    if (data.modules.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['modules'],
        message: 'Complex scenarios must have at least 2 modules',
      });
      return;
    }

    const keys = new Set<string>();
    data.modules.forEach((mod, index) => {
      if (keys.has(mod.tempKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['modules', index, 'tempKey'],
          message: `Duplicate module tempKey: ${mod.tempKey}`,
        });
      }
      keys.add(mod.tempKey);
    });

    data.lessons.forEach((lesson, index) => {
      if (!lesson.moduleTempKey || !keys.has(lesson.moduleTempKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lessons', index, 'moduleTempKey'],
          message: 'Complex scenario lesson must reference a valid module tempKey',
        });
      }
    });
  });

export type ScenarioPlanOutput = z.infer<typeof scenarioPlanOutputSchema>;

export interface PlanValidationResult {
  ok: boolean;
  rejected?: boolean;
  data?: ScenarioPlanOutput;
  errorSummary?: string;
}

export function parseAndValidateScenarioPlan(rawContent: string): PlanValidationResult {
  const cleaned = stripCodeFence(rawContent);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (error) {
    return {
      ok: false,
      errorSummary: `Invalid JSON: ${error instanceof Error ? error.message : 'parse failed'}`,
    };
  }

  if (
    parsed !== null &&
    typeof parsed === 'object' &&
    'error' in parsed &&
    (parsed as { error?: unknown }).error === 'INVALID_SCENARIO'
  ) {
    return {
      ok: false,
      rejected: true,
      errorSummary: 'INVALID_SCENARIO',
    };
  }

  const result = scenarioPlanOutputSchema.safeParse(parsed);
  if (!result.success) {
    const summary = result.error.issues
      .slice(0, 8)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    return { ok: false, errorSummary: summary };
  }

  return { ok: true, data: result.data };
}

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const inner = match?.[1];
  return inner !== undefined ? inner.trim() : trimmed;
}
