import { z } from 'zod';

const ENGLISH_LETTER_REGEX = /[A-Za-z]/;

const englishString = (minLen: number, maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .min(minLen)
    .max(maxLen)
    .refine((val) => ENGLISH_LETTER_REGEX.test(val), {
      message: `${label} must contain English text`,
    });

const practiceCorrectionSchema = z.object({
  category: z.enum([
    'grammar',
    'word_choice',
    'chinglish',
    'missing_info',
    'tone',
  ]),
  originalSegment: z.string().trim().min(1).max(120),
  suggestedSegment: englishString(1, 120, 'suggestedSegment'),
  reasonZh: z.string().trim().min(6).max(160),
});

export const practiceEvaluationOutputSchema = z
  .object({
    outcome: z.enum(['pass', 'partial', 'fail']),
    overallFeedback: z.string().trim().min(8).max(220),
    naturalRewrite: englishString(4, 220, 'naturalRewrite'),
    usedTargetExpression: z.boolean(),
    matchedUserSegment: englishString(1, 220, 'matchedUserSegment').nullable(),
    corrections: z.array(practiceCorrectionSchema).max(6),
  })
  .superRefine((data, ctx) => {
    if (data.usedTargetExpression !== (data.matchedUserSegment !== null)) {
      ctx.addIssue({ code: 'custom', path: ['matchedUserSegment'],
        message: 'Provide a learner quote exactly when usedTargetExpression is true' });
    }
    if (
      (data.outcome === 'partial' || data.outcome === 'fail') &&
      data.corrections.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['corrections'],
        message: `outcome=${data.outcome} must include at least 1 grounded correction`,
      });
    }
  });

export type PracticeEvaluationOutput = z.infer<
  typeof practiceEvaluationOutputSchema
>;

export interface PracticeEvalValidationResult {
  ok: boolean;
  data?: PracticeEvaluationOutput;
  errorSummary?: string;
}

export function parseAndValidatePracticeEvaluation(
  rawContent: string,
): PracticeEvalValidationResult {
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

  const result = practiceEvaluationOutputSchema.safeParse(parsed);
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
