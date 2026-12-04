import { z } from 'zod';

const ENGLISH_REGEX = /[A-Za-z]/;

export const reviewPromptSchema = z
  .object({
    itemType: z.enum(['speaking_recall', 'listening_response']),
    promptZh: z.string().trim().min(10).max(180),
    partnerLineEn: z.string().trim().min(4).max(200).nullable(),
    hintKeywords: z
      .array(z.string().trim().min(1).max(40))
      .min(2)
      .max(4)
      .refine(
        (items) => items.every((item) => ENGLISH_REGEX.test(item)),
        'hintKeywords must contain English words',
      ),
    hintPattern: z.string().trim().min(4).max(140),
    referenceAnswerEn: z
      .string()
      .trim()
      .min(4)
      .max(220)
      .refine((val) => ENGLISH_REGEX.test(val), 'referenceAnswerEn must contain English'),
  })
  .superRefine((data, ctx) => {
    if (data.itemType === 'listening_response') {
      if (!data.partnerLineEn || !ENGLISH_REGEX.test(data.partnerLineEn)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'listening_response requires partnerLineEn containing English',
          path: ['partnerLineEn'],
        });
      }
    } else if (data.partnerLineEn !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'speaking_recall must set partnerLineEn to null',
        path: ['partnerLineEn'],
      });
    }
  });

export type ReviewPromptOutput = z.infer<typeof reviewPromptSchema>;

export interface ReviewPromptValidationResult {
  ok: boolean;
  data?: ReviewPromptOutput;
  errorSummary?: string;
}

function normalizeAscii(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAndValidateReviewPrompt(
  rawContent: string,
  targetExpression: string,
): ReviewPromptValidationResult {
  const cleaned = rawContent
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let jsonValue: unknown;
  try {
    jsonValue = JSON.parse(cleaned);
  } catch (error) {
    return {
      ok: false,
      errorSummary: `Invalid JSON: ${error instanceof Error ? error.message : 'parse failed'}`,
    };
  }

  const parsed = reviewPromptSchema.safeParse(jsonValue);
  if (!parsed.success) {
    return {
      ok: false,
      errorSummary: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    };
  }

  const normTarget = normalizeAscii(targetExpression);
  const normPrompt = normalizeAscii(parsed.data.promptZh);
  if (normTarget.length >= 6 && normPrompt.includes(normTarget)) {
    return {
      ok: false,
      errorSummary: `promptZh leaked target expression "${targetExpression}"`,
    };
  }

  return { ok: true, data: parsed.data };
}
