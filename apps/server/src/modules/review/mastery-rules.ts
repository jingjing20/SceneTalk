import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
} from '@prisma/client';

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export const INDEPENDENT_REVIEW_INTERVAL_DAYS = 3;
export const RETAINED_INTERVAL_STEPS_DAYS = [7, 14, 30, 60] as const;
export const RETAINED_REVIEW_INTERVAL_DAYS = RETAINED_INTERVAL_STEPS_DAYS[0];
export const REVIEW_RETRY_COOLDOWN_HOURS = 4;

export const DEFAULT_TZ_OFFSET_MINUTES = 480;
export const MIN_TZ_OFFSET_MINUTES = -720;
export const MAX_TZ_OFFSET_MINUTES = 840;

export type TaskMasteryStatus =
  | 'not_practiced'
  | 'needs_retry'
  | 'assisted'
  | 'independent';

export type ReviewPriorityReason =
  | 'recent_error'
  | 'needs_independent'
  | 'scheduled_due'
  | 'mastered';

export type MasteryEvent =
  | {
      kind: 'evidence';
      id: string;
      sourceType: EvidenceSourceType;
      assistanceLevel: AssistanceLevel;
      outcome: EvidenceOutcome;
      createdAt: Date;
    }
  | {
      kind: 'conversation_error';
      id: string;
      createdAt: Date;
    };

export interface DerivedKnowledgeMastery {
  masteryState: KnowledgeMasteryState;
  lastReviewedAt: Date | null;
  nextReviewAt: Date | null;
  scheduledIntervalHours: number | null;
  retainedStreak: number;
  lastOutcome: EvidenceOutcome | null;
  hasUnresolvedError: boolean;
}

interface MasteryAccumulator {
  state: KnowledgeMasteryState;
  retainedStreak: number;
  lastOutcome: EvidenceOutcome | null;
  hasUnresolvedError: boolean;
  nextReviewAt: Date | null;
  scheduledIntervalHours: number | null;
}

function addHours(base: Date, hours: number): Date {
  return new Date(base.getTime() + hours * MS_PER_HOUR);
}

function retainedStepHours(streak: number): number {
  const index = Math.min(
    Math.max(streak - 1, 0),
    RETAINED_INTERVAL_STEPS_DAYS.length - 1,
  );
  return RETAINED_INTERVAL_STEPS_DAYS[index]! * 24;
}

function scheduleCooldown(
  acc: MasteryAccumulator,
  sourceType: EvidenceSourceType,
  at: Date,
): void {
  const hours =
    sourceType === EvidenceSourceType.review ? REVIEW_RETRY_COOLDOWN_HOURS : 0;
  acc.scheduledIntervalHours = hours;
  acc.nextReviewAt = addHours(at, hours);
}

function applyCleanPass(
  acc: MasteryAccumulator,
  sourceType: EvidenceSourceType,
  at: Date,
): void {
  acc.hasUnresolvedError = false;

  const promotesOrExtendsRetained =
    sourceType === EvidenceSourceType.review &&
    (acc.state === KnowledgeMasteryState.independent ||
      acc.state === KnowledgeMasteryState.retained);

  if (promotesOrExtendsRetained) {
    if (acc.state === KnowledgeMasteryState.independent) {
      acc.state = KnowledgeMasteryState.retained;
      acc.retainedStreak = 1;
    } else if (
      acc.nextReviewAt === null ||
      at.getTime() >= acc.nextReviewAt.getTime()
    ) {
      acc.retainedStreak = Math.min(
        acc.retainedStreak + 1,
        RETAINED_INTERVAL_STEPS_DAYS.length,
      );
    }
    const hours = retainedStepHours(acc.retainedStreak);
    acc.scheduledIntervalHours = hours;
    acc.nextReviewAt = addHours(at, hours);
    return;
  }

  if (acc.state !== KnowledgeMasteryState.retained) {
    acc.state = KnowledgeMasteryState.independent;
    acc.retainedStreak = 0;
    const hours = INDEPENDENT_REVIEW_INTERVAL_DAYS * 24;
    acc.scheduledIntervalHours = hours;
    acc.nextReviewAt = addHours(at, hours);
    return;
  }

  const hours = retainedStepHours(acc.retainedStreak);
  acc.scheduledIntervalHours = hours;
  const candidate = addHours(at, hours);
  if (!acc.nextReviewAt || candidate.getTime() > acc.nextReviewAt.getTime()) {
    acc.nextReviewAt = candidate;
  }
}

function applyAssistedPass(
  acc: MasteryAccumulator,
  sourceType: EvidenceSourceType,
  assistanceLevel: AssistanceLevel,
  at: Date,
): void {
  if (
    acc.state === KnowledgeMasteryState.unseen ||
    acc.state === KnowledgeMasteryState.exposed
  ) {
    acc.state = KnowledgeMasteryState.assisted;
  } else if (
    sourceType === EvidenceSourceType.review &&
    assistanceLevel === AssistanceLevel.full_reference
  ) {
    acc.state = KnowledgeMasteryState.assisted;
  }

  if (acc.state === KnowledgeMasteryState.assisted) {
    acc.retainedStreak = 0;
    scheduleCooldown(acc, sourceType, at);
    return;
  }

  const hours =
    acc.state === KnowledgeMasteryState.retained
      ? retainedStepHours(acc.retainedStreak)
      : INDEPENDENT_REVIEW_INTERVAL_DAYS * 24;
  acc.scheduledIntervalHours = hours;
  acc.nextReviewAt = addHours(at, hours);
}

function applyPartialOrFail(
  acc: MasteryAccumulator,
  outcome: EvidenceOutcome,
  sourceType: EvidenceSourceType,
  at: Date,
): void {
  acc.hasUnresolvedError = true;
  acc.retainedStreak = 0;

  if (outcome === EvidenceOutcome.partial) {
    if (
      acc.state === KnowledgeMasteryState.unseen ||
      acc.state === KnowledgeMasteryState.exposed
    ) {
      acc.state = KnowledgeMasteryState.assisted;
    } else if (acc.state === KnowledgeMasteryState.retained) {
      acc.state = KnowledgeMasteryState.independent;
    } else if (
      acc.state === KnowledgeMasteryState.independent &&
      sourceType === EvidenceSourceType.review
    ) {
      acc.state = KnowledgeMasteryState.assisted;
    }
  } else {
    if (acc.state === KnowledgeMasteryState.unseen) {
      acc.state = KnowledgeMasteryState.exposed;
    } else if (
      acc.state === KnowledgeMasteryState.independent ||
      acc.state === KnowledgeMasteryState.retained
    ) {
      acc.state = KnowledgeMasteryState.assisted;
    }
  }

  scheduleCooldown(acc, sourceType, at);
}

export function deriveKnowledgeMastery(input: {
  hasExposure: boolean;
  events: MasteryEvent[];
}): DerivedKnowledgeMastery {
  const initialState = input.hasExposure
    ? KnowledgeMasteryState.exposed
    : KnowledgeMasteryState.unseen;

  if (input.events.length === 0) {
    return {
      masteryState: initialState,
      lastReviewedAt: null,
      nextReviewAt: null,
      scheduledIntervalHours: null,
      retainedStreak: 0,
      lastOutcome: null,
      hasUnresolvedError: false,
    };
  }

  const sorted = [...input.events].sort((a, b) => {
    const diff = a.createdAt.getTime() - b.createdAt.getTime();
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  const acc: MasteryAccumulator = {
    state: initialState,
    retainedStreak: 0,
    lastOutcome: null,
    hasUnresolvedError: false,
    nextReviewAt: null,
    scheduledIntervalHours: null,
  };

  for (const event of sorted) {
    if (event.kind === 'conversation_error') {
      acc.hasUnresolvedError = true;
      acc.retainedStreak = 0;
      if (
        acc.state === KnowledgeMasteryState.independent ||
        acc.state === KnowledgeMasteryState.retained
      ) {
        acc.state = KnowledgeMasteryState.assisted;
      } else if (acc.state === KnowledgeMasteryState.unseen) {
        acc.state = KnowledgeMasteryState.exposed;
      }
      acc.scheduledIntervalHours = 0;
      acc.nextReviewAt = event.createdAt;
      continue;
    }

    acc.lastOutcome = event.outcome;
    if (event.outcome === EvidenceOutcome.pass) {
      if (event.assistanceLevel === AssistanceLevel.none) {
        applyCleanPass(acc, event.sourceType, event.createdAt);
      } else {
        applyAssistedPass(
          acc,
          event.sourceType,
          event.assistanceLevel,
          event.createdAt,
        );
      }
      continue;
    }

    applyPartialOrFail(acc, event.outcome, event.sourceType, event.createdAt);
  }

  const lastEvent = sorted[sorted.length - 1]!;
  return {
    masteryState: acc.state,
    lastReviewedAt: lastEvent.createdAt,
    nextReviewAt: acc.nextReviewAt,
    scheduledIntervalHours: acc.scheduledIntervalHours,
    retainedStreak: acc.retainedStreak,
    lastOutcome: acc.lastOutcome,
    hasUnresolvedError: acc.hasUnresolvedError,
  };
}

export function deriveTaskMastery(
  evidences: Array<{
    outcome: EvidenceOutcome;
    assistanceLevel: AssistanceLevel;
  }>,
): TaskMasteryStatus {
  if (evidences.length === 0) {
    return 'not_practiced';
  }

  if (
    evidences.some(
      (e) =>
        e.outcome === EvidenceOutcome.pass &&
        e.assistanceLevel === AssistanceLevel.none,
    )
  ) {
    return 'independent';
  }

  if (
    evidences.some(
      (e) =>
        e.outcome === EvidenceOutcome.pass ||
        e.outcome === EvidenceOutcome.partial,
    )
  ) {
    return 'assisted';
  }

  return 'needs_retry';
}

export function classifyReviewPriority(input: {
  masteryState: KnowledgeMasteryState;
  hasUnresolvedError: boolean;
  nextReviewAt: Date | null;
  now: Date;
}): { isDue: boolean; priorityRank: number; reason: ReviewPriorityReason } | null {
  if (!input.nextReviewAt) {
    return null;
  }

  const due = input.nextReviewAt.getTime() <= input.now.getTime();
  if (due) {
    if (input.hasUnresolvedError) {
      return { isDue: true, priorityRank: 1, reason: 'recent_error' };
    }
    if (input.masteryState === KnowledgeMasteryState.assisted) {
      return { isDue: true, priorityRank: 2, reason: 'needs_independent' };
    }
    return { isDue: true, priorityRank: 3, reason: 'scheduled_due' };
  }

  if (
    input.masteryState === KnowledgeMasteryState.independent ||
    input.masteryState === KnowledgeMasteryState.retained
  ) {
    return { isDue: false, priorityRank: 4, reason: 'mastered' };
  }

  return null;
}

export function selectDailyReviewSession(
  dueItems: ReadonlyArray<{
    knowledgeItemId: string;
    kind: KnowledgeKind;
    priorityRank: number;
  }>,
  limit: number,
): string[] {
  if (limit <= 0 || dueItems.length === 0) {
    return [];
  }

  const buckets = new Map<
    number,
    Array<{ knowledgeItemId: string; kind: KnowledgeKind }>
  >();
  for (const item of dueItems) {
    const list = buckets.get(item.priorityRank) ?? [];
    list.push({ knowledgeItemId: item.knowledgeItemId, kind: item.kind });
    buckets.set(item.priorityRank, list);
  }

  const ranks = [...buckets.keys()].sort((a, b) => a - b);
  const selected: string[] = [];

  for (const rank of ranks) {
    const items = buckets.get(rank)!;
    const expressions: string[] = [];
    const listening: string[] = [];
    for (const item of items) {
      if (item.kind === KnowledgeKind.listening_intent) {
        listening.push(item.knowledgeItemId);
      } else {
        expressions.push(item.knowledgeItemId);
      }
    }

    let preferListening = items[0]!.kind === KnowledgeKind.listening_intent;
    let exprIdx = 0;
    let listIdx = 0;

    while (
      selected.length < limit &&
      (exprIdx < expressions.length || listIdx < listening.length)
    ) {
      const canTakeListening = listIdx < listening.length;
      const canTakeExpression = exprIdx < expressions.length;

      if (preferListening && canTakeListening) {
        selected.push(listening[listIdx++]!);
        preferListening = false;
      } else if (!preferListening && canTakeExpression) {
        selected.push(expressions[exprIdx++]!);
        preferListening = true;
      } else if (canTakeExpression) {
        selected.push(expressions[exprIdx++]!);
      } else if (canTakeListening) {
        selected.push(listening[listIdx++]!);
      }
    }

    if (selected.length >= limit) {
      break;
    }
  }

  return selected;
}

export function formatLocalDayKey(date: Date, tzOffsetMinutes: number): string {
  const shifted = new Date(date.getTime() + tzOffsetMinutes * MS_PER_MINUTE);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDayRangeUtc(
  now: Date,
  tzOffsetMinutes: number,
): { startUtc: Date; endUtc: Date; todayKey: string } {
  const shifted = new Date(now.getTime() + tzOffsetMinutes * MS_PER_MINUTE);
  const startLocalMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  const startUtcMs = startLocalMs - tzOffsetMinutes * MS_PER_MINUTE;
  return {
    startUtc: new Date(startUtcMs),
    endUtc: new Date(startUtcMs + MS_PER_DAY),
    todayKey: formatLocalDayKey(now, tzOffsetMinutes),
  };
}

export function computeStreakDays(
  activeDates: ReadonlyArray<Date>,
  now: Date,
  tzOffsetMinutes: number,
): number {
  if (activeDates.length === 0) {
    return 0;
  }

  const activeDayKeys = new Set<string>();
  for (const d of activeDates) {
    activeDayKeys.add(formatLocalDayKey(d, tzOffsetMinutes));
  }

  const { startUtc, todayKey } = getLocalDayRangeUtc(now, tzOffsetMinutes);
  const yesterdayMidUtc = new Date(startUtc.getTime() - MS_PER_HOUR);
  const yesterdayKey = formatLocalDayKey(yesterdayMidUtc, tzOffsetMinutes);

  let cursorUtcMs: number;
  if (activeDayKeys.has(todayKey)) {
    cursorUtcMs = startUtc.getTime() + MS_PER_HOUR;
  } else if (activeDayKeys.has(yesterdayKey)) {
    cursorUtcMs = startUtc.getTime() - MS_PER_HOUR;
  } else {
    return 0;
  }

  let streak = 0;
  while (
    activeDayKeys.has(formatLocalDayKey(new Date(cursorUtcMs), tzOffsetMinutes))
  ) {
    streak += 1;
    cursorUtcMs -= MS_PER_DAY;
  }

  return streak;
}
