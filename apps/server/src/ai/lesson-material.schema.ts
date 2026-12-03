import { z } from 'zod';

const ENGLISH_LETTER_REGEX = /[A-Za-z]/;

export function normalizeExpressionText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

const englishString = (minLen: number, maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .min(minLen)
    .max(maxLen)
    .refine((val) => ENGLISH_LETTER_REGEX.test(val), {
      message: `${label} must contain English text`,
    });

const expressionItemSchema = z.object({
  role: z.enum(['speaking', 'listening']),
  usageSlot: z.enum(['phrase', 'sentence', 'pattern']),
  english: englishString(2, 140, 'english'),
  meaningZh: z.string().trim().min(2).max(80),
  usageNote: z.string().trim().min(4).max(180),
  exampleEn: englishString(4, 220, 'exampleEn'),
  exampleZh: z.string().trim().min(2).max(140),
});

const expressionGroupSchema = z.object({
  title: z.string().trim().min(2).max(30),
  sortOrder: z.number().int().min(1),
  expressions: z.array(expressionItemSchema).min(1),
});

const dialogueTurnSchema = z.object({
  speaker: z.string().trim().min(1).max(30),
  isLearner: z.boolean(),
  english: englishString(2, 260, 'dialogue.english'),
  chinese: z.string().trim().min(2).max(200),
});

export const lessonMaterialOutputSchema = z
  .object({
    lessonOverview: z.string().trim().min(10).max(200),
    groups: z.array(expressionGroupSchema).min(1).max(4),
    dialogue: z.object({
      setting: z.string().trim().min(4).max(140),
      turns: z.array(dialogueTurnSchema).min(6).max(8),
    }),
  })
  .superRefine((data, ctx) => {
    const allExpressions = data.groups.flatMap((g) => g.expressions);
    if (allExpressions.length < 6 || allExpressions.length > 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['groups'],
        message: `Total expressions across all groups must be 6-8, got ${allExpressions.length}`,
      });
    }

    const speakingCount = allExpressions.filter((e) => e.role === 'speaking').length;
    const listeningCount = allExpressions.filter((e) => e.role === 'listening').length;

    if (speakingCount < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['groups'],
        message: `Must include at least 3 speaking expressions, got ${speakingCount}`,
      });
    }

    if (listeningCount < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['groups'],
        message: `Must include at least 2 listening expressions, got ${listeningCount}`,
      });
    }

    const seenKeys = new Set<string>();
    data.groups.forEach((group, gIdx) => {
      group.expressions.forEach((expr, eIdx) => {
        const key = `${normalizeExpressionText(expr.english)}::${expr.usageSlot}`;
        if (seenKeys.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['groups', gIdx, 'expressions', eIdx, 'english'],
            message: `Duplicate normalized expression + usageSlot: ${expr.english}`,
          });
        }
        seenKeys.add(key);
      });
    });

    const hasLearnerTurn = data.dialogue.turns.some((t) => t.isLearner);
    const hasPartnerTurn = data.dialogue.turns.some((t) => !t.isLearner);
    if (!hasLearnerTurn || !hasPartnerTurn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dialogue', 'turns'],
        message: 'Dialogue must include both learner (isLearner=true) and partner (isLearner=false) turns',
      });
    }
  });

export type LessonMaterialOutput = z.infer<typeof lessonMaterialOutputSchema>;

export interface MaterialValidationResult {
  ok: boolean;
  data?: LessonMaterialOutput;
  errorSummary?: string;
}

export function parseAndValidateLessonMaterial(rawContent: string): MaterialValidationResult {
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

  const result = lessonMaterialOutputSchema.safeParse(parsed);
  if (!result.success) {
    const summary = result.error.issues
      .slice(0, 10)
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
