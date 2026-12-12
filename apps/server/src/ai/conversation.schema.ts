import { z } from 'zod';

export type ConversationMode = 'practice' | 'lesson_exam' | 'scenario_exam';

const ENGLISH_REGEX = /[A-Za-z]/;
const FAKE_PRONUNCIATION_SCORE_REGEX =
  /(发音评分|发音得分|发音分数|pronunciation\s*score|\b\d{1,3}\s*\/\s*100\b.*发音|发音.*\b\d{1,3}\s*分)/i;

const errorCategorySchema = z.enum([
  'grammar',
  'word_choice',
  'chinglish',
  'missing_info',
  'tone',
]);

export const nextTurnAssistSchema = z.object({
  hintKeywords: z
    .array(z.string().trim().min(1).max(40))
    .min(2)
    .max(4)
    .refine(
      (items) => items.every((item) => ENGLISH_REGEX.test(item)),
      'hintKeywords must contain English words',
    ),
  hintPattern: z.string().trim().min(4).max(140),
  fullReferenceEn: z
    .string()
    .trim()
    .min(4)
    .max(220)
    .refine((val) => ENGLISH_REGEX.test(val), 'fullReferenceEn must contain English'),
});

export const conversationOpeningSchema = z.object({
  partnerRole: z.string().trim().min(2).max(60),
  sceneContextZh: z.string().trim().min(10).max(180),
  openingLineEn: z
    .string()
    .trim()
    .min(4)
    .max(240)
    .refine((val) => ENGLISH_REGEX.test(val), 'openingLineEn must contain English'),
  openingTranslationZh: z.string().trim().min(4).max(240),
  nextTurnAssist: nextTurnAssistSchema,
});

export const conversationReplySchema = z.object({
  replyEn: z
    .string()
    .trim()
    .min(4)
    .max(260)
    .refine((val) => ENGLISH_REGEX.test(val), 'replyEn must contain English'),
  translationZh: z.string().trim().min(4).max(260),
  taskGoalReached: z.boolean(),
  shouldWrapUp: z.boolean(),
  nextTurnAssist: nextTurnAssistSchema,
});

const conversationCorrectionSchema = z.object({
  category: errorCategorySchema,
  originalSegment: z.string().trim().min(1).max(140),
  suggestedSegment: z
    .string()
    .trim()
    .min(1)
    .max(140)
    .refine((val) => ENGLISH_REGEX.test(val), 'suggestedSegment must contain English'),
  reasonZh: z.string().trim().min(6).max(180),
  knowledgeItemId: z.string().nullable().optional().default(null),
});

export const conversationChecklistItemSchema = z.object({
  label: z.string().trim().min(2).max(80),
  lessonId: z.string().nullable().optional().default(null),
  passed: z.boolean(),
  evidenceZh: z.string().trim().min(6).max(180),
});

export const conversationEvaluationSchema = z
  .object({
    outcome: z.enum(['pass', 'partial', 'fail']),
    overallFeedback: z.string().trim().min(10).max(320),
    strengths: z.array(z.string().trim().min(4).max(140)).min(1).max(3),
    checklist: z.array(conversationChecklistItemSchema).max(10).optional().default([]),
    demonstratedKnowledgeItems: z.array(z.object({
      knowledgeItemId: z.string(),
      matchedUtteranceSegment: z.string().trim().min(2).max(220),
    })).max(20),
    corrections: z.array(conversationCorrectionSchema).max(8),
  })
  .superRefine((data, ctx) => {
    if (
      (data.outcome === 'partial' || data.outcome === 'fail') &&
      data.corrections.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'partial or fail outcome must include at least 1 correction',
        path: ['corrections'],
      });
    }

    if (
      data.outcome === 'pass' &&
      data.checklist.length > 0 &&
      data.checklist.some((item) => !item.passed)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'pass outcome cannot contain failed checklist items',
        path: ['checklist'],
      });
    }

    const combinedText = [
      data.overallFeedback,
      ...data.strengths,
      ...data.checklist.map((item) => item.evidenceZh),
      ...data.corrections.map((c) => c.reasonZh),
    ].join(' ');
    if (FAKE_PRONUNCIATION_SCORE_REGEX.test(combinedText)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Evaluation must not fabricate pronunciation scores from text',
        path: ['overallFeedback'],
      });
    }
  });

export type NextTurnAssist = z.infer<typeof nextTurnAssistSchema>;
export type ConversationOpeningOutput = z.infer<typeof conversationOpeningSchema>;
export type ConversationReplyOutput = z.infer<typeof conversationReplySchema>;
export type ConversationChecklistItem = z.infer<typeof conversationChecklistItemSchema>;
export type ConversationEvaluationOutput = z.infer<typeof conversationEvaluationSchema> & { demonstratedKnowledgeItemIds: string[] };

export interface SchemaValidationResult<T> {
  ok: boolean;
  data?: T;
  errorSummary?: string;
}

function parseJsonObject(rawContent: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const cleaned = rawContent
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return { ok: true, value: JSON.parse(cleaned) };
  } catch (error) {
    return {
      ok: false,
      error: `Invalid JSON: ${error instanceof Error ? error.message : 'parse failed'}`,
    };
  }
}

export function parseAndValidateConversationOpening(
  rawContent: string,
): SchemaValidationResult<ConversationOpeningOutput> {
  const parsedJson = parseJsonObject(rawContent);
  if (!parsedJson.ok) {
    return { ok: false, errorSummary: parsedJson.error };
  }

  const parsed = conversationOpeningSchema.safeParse(parsedJson.value);
  if (!parsed.success) {
    return {
      ok: false,
      errorSummary: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    };
  }

  return { ok: true, data: parsed.data };
}

export function parseAndValidateConversationReply(
  rawContent: string,
): SchemaValidationResult<ConversationReplyOutput> {
  const parsedJson = parseJsonObject(rawContent);
  if (!parsedJson.ok) {
    return { ok: false, errorSummary: parsedJson.error };
  }

  const parsed = conversationReplySchema.safeParse(parsedJson.value);
  if (!parsed.success) {
    return {
      ok: false,
      errorSummary: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    };
  }

  return { ok: true, data: parsed.data };
}

export interface EvaluationValidationOptions {
  mode?: ConversationMode;
  validLessonIds?: Set<string>;
}

export function parseAndValidateConversationEvaluation(
  rawContent: string,
  validKnowledgeItemIds: Set<string>,
  options: EvaluationValidationOptions = {},
): SchemaValidationResult<ConversationEvaluationOutput> {
  const parsedJson = parseJsonObject(rawContent);
  if (!parsedJson.ok) {
    return { ok: false, errorSummary: parsedJson.error };
  }

  const parsed = conversationEvaluationSchema.safeParse(parsedJson.value);
  if (!parsed.success) {
    return {
      ok: false,
      errorSummary: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    };
  }

  const mode = options.mode ?? 'practice';
  const validLessonIds = options.validLessonIds ?? new Set<string>();

  if (
    (mode === 'lesson_exam' || mode === 'scenario_exam') &&
    parsed.data.checklist.length === 0
  ) {
    return {
      ok: false,
      errorSummary: 'checklist: exam evaluation must include at least 1 checklist item',
    };
  }

  const sanitizedChecklist = parsed.data.checklist.map((item) => ({
    ...item,
    lessonId:
      item.lessonId && validLessonIds.has(item.lessonId)
        ? item.lessonId
        : null,
  }));

  if (mode === 'scenario_exam' && validLessonIds.size > 0) {
    const coveredLessonIds = new Set(
      sanitizedChecklist
        .map((item) => item.lessonId)
        .filter((id): id is string => id !== null),
    );
    const missingCount = Array.from(validLessonIds).filter(
      (id) => !coveredLessonIds.has(id),
    ).length;
    if (missingCount > 0) {
      return {
        ok: false,
        errorSummary: `checklist: scenario_exam must evaluate every active lessonId (missing ${missingCount})`,
      };
    }
  }

  const sanitizedCorrections = parsed.data.corrections.map((c) => ({
    ...c,
    knowledgeItemId:
      c.knowledgeItemId && validKnowledgeItemIds.has(c.knowledgeItemId)
        ? c.knowledgeItemId
        : null,
  }));

  const errorKnowledgeIds = new Set(
    sanitizedCorrections
      .map((c) => c.knowledgeItemId)
      .filter((id): id is string => id !== null),
  );

  const demonstratedKnowledgeItems = parsed.data.demonstratedKnowledgeItems.filter(
    ({ knowledgeItemId: id }) => z.string().uuid().safeParse(id).success &&
      validKnowledgeItemIds.has(id) && !errorKnowledgeIds.has(id),
  );

  const sanitized: ConversationEvaluationOutput = {
    ...parsed.data,
    checklist: sanitizedChecklist,
    demonstratedKnowledgeItems,
    demonstratedKnowledgeItemIds: [...new Set(demonstratedKnowledgeItems.map(item => item.knowledgeItemId))],
    corrections: sanitizedCorrections,
  };

  return { ok: true, data: sanitized };
}
