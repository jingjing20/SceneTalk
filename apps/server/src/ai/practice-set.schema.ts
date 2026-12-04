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

const practiceItemPlanSchema = z.object({
  itemType: z.enum(['speaking_recall', 'listening_response']),
  targetKnowledgeItemId: z.string().uuid('targetKnowledgeItemId must be a valid UUID'),
  sortOrder: z.number().int().min(1),
  promptZh: z.string().trim().min(8).max(160),
  partnerLineEn: z.string().trim().min(2).max(220).nullable(),
  hintKeywords: z
    .array(englishString(1, 60, 'hintKeyword'))
    .min(2)
    .max(4),
  hintPattern: z.string().trim().min(4).max(140),
  referenceAnswerEn: englishString(4, 200, 'referenceAnswerEn'),
});

export interface PracticeSetOutput {
  items: Array<z.infer<typeof practiceItemPlanSchema>>;
}

export interface PracticeSetValidationResult {
  ok: boolean;
  data?: PracticeSetOutput;
  errorSummary?: string;
}

export function parseAndValidatePracticeSet(
  rawContent: string,
  validKnowledgeItemIds: ReadonlySet<string>,
): PracticeSetValidationResult {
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

  const schema = z
    .object({
      items: z.array(practiceItemPlanSchema).min(4).max(5),
    })
    .superRefine((data, ctx) => {
      const speakingCount = data.items.filter(
        (item) => item.itemType === 'speaking_recall',
      ).length;
      const listeningCount = data.items.filter(
        (item) => item.itemType === 'listening_response',
      ).length;

      if (speakingCount < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items'],
          message: `Must include at least 2 speaking_recall items, got ${speakingCount}`,
        });
      }
      if (listeningCount < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items'],
          message: `Must include at least 1 listening_response item, got ${listeningCount}`,
        });
      }

      data.items.forEach((item, index) => {
        if (
          validKnowledgeItemIds.size > 0 &&
          !validKnowledgeItemIds.has(item.targetKnowledgeItemId)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', index, 'targetKnowledgeItemId'],
            message: `targetKnowledgeItemId ${item.targetKnowledgeItemId} is not from this lesson`,
          });
        }

        if (item.itemType === 'speaking_recall' && item.partnerLineEn !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', index, 'partnerLineEn'],
            message: 'speaking_recall item must have partnerLineEn = null',
          });
        }

        if (item.itemType === 'listening_response') {
          if (!item.partnerLineEn || !ENGLISH_LETTER_REGEX.test(item.partnerLineEn)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['items', index, 'partnerLineEn'],
              message: 'listening_response item must have a non-empty English partnerLineEn',
            });
          }
        }
      });
    });

  const result = schema.safeParse(parsed);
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
