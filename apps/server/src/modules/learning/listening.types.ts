import { randomInt } from 'crypto';
import { z } from 'zod';

export const LISTENING_VARIANT_STYLES = [
  'standard',
  'casual',
  'paraphrase',
] as const;

export const LISTENING_OPTION_IDS = ['a', 'b', 'c', 'd'] as const;

export type ListeningVariantStyle = (typeof LISTENING_VARIANT_STYLES)[number];
export type ListeningOptionId = (typeof LISTENING_OPTION_IDS)[number];

export interface ListeningVariant {
  id: string;
  text: string;
  style: ListeningVariantStyle;
}

export interface ListeningOption {
  id: ListeningOptionId;
  textZh: string;
}

export interface ListeningSuggestedResponse {
  en: string;
  zh: string;
}

export interface StoredListeningJson {
  variants: ListeningVariant[];
  options: ListeningOption[];
  correctOptionId: ListeningOptionId;
  suggestedResponses: ListeningSuggestedResponse[];
}

export interface PublicListeningIntentDto {
  knowledgeItemId: string;
  meaningZh: string;
  usageNote: string;
  variants: ListeningVariant[];
  options: ListeningOption[];
  suggestedResponses: ListeningSuggestedResponse[];
}

const storedListeningJsonSchema = z.object({
  variants: z
    .array(
      z.object({
        id: z.string().min(1),
        text: z.string().min(1),
        style: z.enum(LISTENING_VARIANT_STYLES),
      }),
    )
    .min(1),
  options: z
    .array(
      z.object({
        id: z.enum(LISTENING_OPTION_IDS),
        textZh: z.string().min(1),
      }),
    )
    .length(4),
  correctOptionId: z.enum(LISTENING_OPTION_IDS),
  suggestedResponses: z
    .array(
      z.object({
        en: z.string().min(1),
        zh: z.string().min(1),
      }),
    )
    .min(1),
});

export function parseStoredListeningJson(
  raw: unknown,
): StoredListeningJson | null {
  const parsed = storedListeningJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  return parsed.data;
}

export function buildStoredListeningJson(input: {
  meaningZh: string;
  variants: Array<{ text: string; style: ListeningVariantStyle }>;
  distractorsZh: string[];
  suggestedResponses: ListeningSuggestedResponse[];
}): StoredListeningJson {
  const standardVariants = input.variants.filter((v) => v.style === 'standard');
  const otherVariants = input.variants.filter((v) => v.style !== 'standard');
  const orderedVariants: ListeningVariant[] = [
    ...standardVariants,
    ...otherVariants,
  ].map((variant, idx) => ({
    id: `v${idx + 1}`,
    text: variant.text,
    style: variant.style,
  }));

  const rawOptions: Array<{ textZh: string; isCorrect: boolean }> = [
    { textZh: input.meaningZh, isCorrect: true },
    ...input.distractorsZh.map((textZh) => ({ textZh, isCorrect: false })),
  ];

  for (let i = rawOptions.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const tmp = rawOptions[i]!;
    rawOptions[i] = rawOptions[j]!;
    rawOptions[j] = tmp;
  }

  let correctOptionId: ListeningOptionId = 'a';
  const options: ListeningOption[] = rawOptions.map((item, idx) => {
    const id = LISTENING_OPTION_IDS[idx]!;
    if (item.isCorrect) {
      correctOptionId = id;
    }
    return { id, textZh: item.textZh };
  });

  return {
    variants: orderedVariants,
    options,
    correctOptionId,
    suggestedResponses: input.suggestedResponses,
  };
}

export function selectReviewListeningVariant(
  variants: ListeningVariant[],
  recentEvidencesDesc: Array<{ feedbackJson: unknown; createdAt: Date }>,
): ListeningVariant {
  if (variants.length === 0) {
    throw new Error('Listening intent has no variants');
  }

  const validIds = new Set(variants.map((v) => v.id));
  const lastUsedMsByVariant = new Map<string, number>();
  let mostRecentVariantId: string | null = null;

  for (const record of recentEvidencesDesc) {
    const variantId = extractVariantIdFromFeedback(record.feedbackJson);
    if (!variantId || !validIds.has(variantId)) {
      continue;
    }
    if (mostRecentVariantId === null) {
      mostRecentVariantId = variantId;
    }
    const ts = record.createdAt.getTime();
    const prev = lastUsedMsByVariant.get(variantId);
    if (prev === undefined || ts > prev) {
      lastUsedMsByVariant.set(variantId, ts);
    }
  }

  if (mostRecentVariantId === null) {
    return variants.find((v) => v.id === 'v2') ?? variants[1] ?? variants[0]!;
  }

  const candidates = variants.filter((v) => v.id !== mostRecentVariantId);
  const pool = candidates.length > 0 ? candidates : variants;

  let chosen = pool[0]!;
  let oldestUsedMs = lastUsedMsByVariant.get(chosen.id) ?? Number.NEGATIVE_INFINITY;

  for (let i = 1; i < pool.length; i += 1) {
    const candidate = pool[i]!;
    const usedMs =
      lastUsedMsByVariant.get(candidate.id) ?? Number.NEGATIVE_INFINITY;
    if (usedMs < oldestUsedMs) {
      chosen = candidate;
      oldestUsedMs = usedMs;
    }
  }

  return chosen;
}

export function extractVariantIdFromFeedback(feedbackJson: unknown): string | null {
  if (!feedbackJson || typeof feedbackJson !== 'object' || Array.isArray(feedbackJson)) {
    return null;
  }
  const value = (feedbackJson as Record<string, unknown>).variantId;
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}
