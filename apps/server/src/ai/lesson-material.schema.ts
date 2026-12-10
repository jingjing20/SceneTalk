import { z } from 'zod';

const ENGLISH_LETTER_REGEX = /[A-Za-z]/;

const ENGLISH_STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'do',
  'does',
  'did',
  'have',
  'has',
  'had',
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'with',
  'by',
  'from',
  'about',
  'as',
  'into',
  'through',
  'after',
  'over',
  'between',
  'out',
  'against',
  'during',
  'without',
  'before',
  'under',
  'around',
  'among',
  'and',
  'or',
  'but',
  'if',
  'so',
  'than',
  'that',
  'this',
  'these',
  'those',
  'it',
  'its',
  'i',
  'me',
  'my',
  'mine',
  'you',
  'your',
  'yours',
  'we',
  'us',
  'our',
  'ours',
  'they',
  'them',
  'their',
  'theirs',
  'he',
  'him',
  'his',
  'she',
  'her',
  'hers',
  'here',
  'there',
  'what',
  'which',
  'who',
  'whom',
  'how',
  'when',
  'where',
  'why',
  'just',
  'very',
  'really',
  'please',
  'hey',
  'hi',
  'hello',
  'oh',
  'well',
  'uh',
  'um',
  'ok',
  'okay',
  'yeah',
  'yes',
  'no',
  'not',
  'don',
  'doesn',
  'didn',
  'can',
  'won',
  'wouldn',
  'shouldn',
  'couldn',
  'isn',
  'aren',
  'wasn',
  'weren',
  'haven',
  'hasn',
  'hadn',
  've',
  're',
  'll',
  'd',
  'm',
  's',
  't',
  'any',
  'some',
  'all',
  'one',
  'many',
  'much',
  'more',
  'most',
  'few',
  'less',
  'other',
  'another',
  'each',
  'every',
  'both',
  'either',
  'neither',
  'such',
  'own',
  'same',
  'too',
  'also',
  'now',
  'then',
  'still',
  'even',
]);

export function normalizeExpressionText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeChineseOption(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function extractContentWords(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !ENGLISH_STOP_WORDS.has(token));
  return new Set(tokens);
}

export function computeContentWordOverlapRatio(
  standardText: string,
  paraphraseText: string,
): number {
  const standardWords = extractContentWords(standardText);
  const paraphraseWords = extractContentWords(paraphraseText);
  if (standardWords.size === 0 || paraphraseWords.size === 0) {
    return 1;
  }

  let overlapCount = 0;
  for (const word of standardWords) {
    if (paraphraseWords.has(word)) {
      overlapCount += 1;
    }
  }

  return overlapCount / Math.min(standardWords.size, paraphraseWords.size);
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

const speakingExpressionItemSchema = z.object({
  role: z.literal('speaking'),
  usageSlot: z.enum(['phrase', 'sentence', 'pattern']),
  english: englishString(2, 140, 'english'),
  meaningZh: z.string().trim().min(2).max(80),
  usageNote: z.string().trim().min(4).max(240),
  exampleEn: englishString(4, 220, 'exampleEn'),
  exampleZh: z.string().trim().min(2).max(140),
});

const expressionGroupSchema = z.object({
  title: z.string().trim().min(2).max(30),
  sortOrder: z.number().int().min(1),
  expressions: z.array(speakingExpressionItemSchema).min(1),
});

const listeningVariantSchema = z.object({
  text: englishString(2, 160, 'listeningIntent.variant.text'),
  style: z.enum(['standard', 'casual', 'paraphrase']),
});

const suggestedResponseSchema = z.object({
  en: englishString(2, 160, 'suggestedResponse.en'),
  zh: z.string().trim().min(2).max(120),
});

const listeningIntentSchema = z.object({
  meaningZh: z.string().trim().min(2).max(40),
  usageNote: z.string().trim().min(4).max(160),
  variants: z.array(listeningVariantSchema).min(3).max(4),
  distractorsZh: z.array(z.string().trim().min(2).max(40)).length(3),
  suggestedResponses: z.array(suggestedResponseSchema).min(1).max(2),
});

const dialogueTurnSchema = z.object({
  speaker: z.string().trim().min(1).max(30),
  isLearner: z.boolean(),
  english: englishString(2, 260, 'dialogue.english'),
  chinese: z.string().trim().min(2).max(200),
});

export const lessonMaterialOutputSchema = z
  .object({
    lessonOverview: z.string().trim().min(10).max(260),
    groups: z.array(expressionGroupSchema).min(2).max(5),
    listeningIntents: z.array(listeningIntentSchema).min(3).max(5),
    dialogue: z.object({
      setting: z.string().trim().min(4).max(180),
      turns: z.array(dialogueTurnSchema).min(10).max(14),
    }),
  })
  .superRefine((data, ctx) => {
    const allExpressions = data.groups.flatMap((g) => g.expressions);
    if (allExpressions.length < 7 || allExpressions.length > 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['groups'],
        message: `Total speaking expressions across all groups must be 7-10, got ${allExpressions.length}`,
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

    const seenStandardIntents = new Set<string>();
    data.listeningIntents.forEach((intent, iIdx) => {
      const standardVariants = intent.variants.filter((v) => v.style === 'standard');
      const casualVariants = intent.variants.filter((v) => v.style === 'casual');
      const paraphraseVariants = intent.variants.filter(
        (v) => v.style === 'paraphrase',
      );

      if (standardVariants.length !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['listeningIntents', iIdx, 'variants'],
          message: `Each listening intent must have exactly 1 standard variant, got ${standardVariants.length}`,
        });
      }

      if (casualVariants.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['listeningIntents', iIdx, 'variants'],
          message: 'Each listening intent must include at least 1 casual variant',
        });
      }

      if (paraphraseVariants.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['listeningIntents', iIdx, 'variants'],
          message:
            'Each listening intent must include at least 1 paraphrase variant',
        });
      }

      const seenVariantTexts = new Set<string>();
      intent.variants.forEach((variant, vIdx) => {
        const normalized = normalizeExpressionText(variant.text);
        if (seenVariantTexts.has(normalized)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['listeningIntents', iIdx, 'variants', vIdx, 'text'],
            message: `Duplicate normalized variant text within intent: ${variant.text}`,
          });
        }
        seenVariantTexts.add(normalized);
      });

      const standardVariant = standardVariants[0];
      if (standardVariant) {
        const standardKey = normalizeExpressionText(standardVariant.text);
        if (seenStandardIntents.has(standardKey)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['listeningIntents', iIdx, 'variants'],
            message: `Duplicate listening intent standard variant across lesson: ${standardVariant.text}`,
          });
        }
        seenStandardIntents.add(standardKey);

        if (paraphraseVariants.length > 0) {
          const hasDistinctParaphrase = paraphraseVariants.some(
            (v) => computeContentWordOverlapRatio(standardVariant.text, v.text) < 0.5,
          );
          if (!hasDistinctParaphrase) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['listeningIntents', iIdx, 'variants'],
              message:
                'At least 1 paraphrase variant must have content-word overlap < 50% with the standard variant',
            });
          }
        }
      }

      const normalizedMeaning = normalizeChineseOption(intent.meaningZh);
      const seenDistractors = new Set<string>();
      intent.distractorsZh.forEach((distractor, dIdx) => {
        const normalizedDistractor = normalizeChineseOption(distractor);
        if (normalizedDistractor === normalizedMeaning) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['listeningIntents', iIdx, 'distractorsZh', dIdx],
            message: 'Distractor must not equal meaningZh',
          });
        }
        if (seenDistractors.has(normalizedDistractor)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['listeningIntents', iIdx, 'distractorsZh', dIdx],
            message: `Duplicate distractor: ${distractor}`,
          });
        }
        seenDistractors.add(normalizedDistractor);
      });
    });

    const hasLearnerTurn = data.dialogue.turns.some((t) => t.isLearner);
    const hasPartnerTurn = data.dialogue.turns.some((t) => !t.isLearner);
    if (!hasLearnerTurn || !hasPartnerTurn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dialogue', 'turns'],
        message:
          'Dialogue must include both learner (isLearner=true) and partner (isLearner=false) turns',
      });
    }
  });

export type LessonMaterialOutput = z.infer<typeof lessonMaterialOutputSchema>;

export interface MaterialValidationResult {
  ok: boolean;
  data?: LessonMaterialOutput;
  errorSummary?: string;
}

export function parseAndValidateLessonMaterial(
  rawContent: string,
): MaterialValidationResult {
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
