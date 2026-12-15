import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
  ReviewMode,
} from '@prisma/client';

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export const INDEPENDENT_REVIEW_INTERVAL_DAYS = 3;
export const RETAINED_INTERVAL_STEPS_DAYS = [7, 14, 30, 60] as const;
export const RETAINED_REVIEW_INTERVAL_DAYS = RETAINED_INTERVAL_STEPS_DAYS[0];
export const REVIEW_RETRY_COOLDOWN_HOURS = 4;
export const FIRST_RECALL_DELAY_HOURS = 24;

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
  | 'first_recall'
  | 'mastered';

export type MasteryEvent =
  | {
      kind: 'evidence';
      id: string;
      sourceType: EvidenceSourceType;
      reviewMode?: ReviewMode | null;
      targetDemonstrated?: boolean | null;
      targetVerificationFailed?: boolean;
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
  promotionBlock: 'recent_drill' | 'early' | null;
  hasUnresolvedError: boolean;
}

const INDEPENDENT_HOURS = INDEPENDENT_REVIEW_INTERVAL_DAYS * 24;
const SYNONYM_PASS_BACKOFF_DAYS = [1, 3, 7, 14, 30] as const;
const DRILL_PROMOTION_GUARD_HOURS = 12;

function compareEvents(a: MasteryEvent, b: MasteryEvent) {
  return a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
}

// null means that the previous error state survives this event.
function errorStateChange(event: MasteryEvent): boolean | null {
  if (event.kind === 'conversation_error') return true;
  if (event.reviewMode === 'drill') return null;
  if (event.outcome !== 'pass') return true;
  if (event.sourceType === 'review' && event.reviewMode !== 'blind') return null;
  if (event.assistanceLevel !== 'none' || event.targetDemonstrated === false ||
      event.targetVerificationFailed) return null;
  return false;
}

export function hasUnresolvedError(events: readonly MasteryEvent[]): boolean {
  for (const event of [...events].sort((a, b) => compareEvents(b, a))) {
    const change = errorStateChange(event);
    if (change !== null) return change;
  }
  return false;
}

export function resolveFirstRecallAt(
  completedLinks: ReadonlyArray<{
    lessonCompletedAt: Date | null;
    materialCreatedAt: Date;
  }>,
): Date | null {
  let minAnchorMs: number | null = null;
  for (const link of completedLinks) {
    if (!link.lessonCompletedAt) continue;
    const anchorMs = Math.max(
      link.lessonCompletedAt.getTime(),
      link.materialCreatedAt.getTime(),
    );
    if (minAnchorMs === null || anchorMs < minAnchorMs) {
      minAnchorMs = anchorMs;
    }
  }
  return minAnchorMs === null
    ? null
    : new Date(minAnchorMs + FIRST_RECALL_DELAY_HOURS * MS_PER_HOUR);
}

export function deriveKnowledgeMastery(input: {
  hasExposure: boolean;
  events: MasteryEvent[];
  firstRecallAt?: Date | null;
}): DerivedKnowledgeMastery {
  const sorted = [...input.events].sort(compareEvents);
  const result: DerivedKnowledgeMastery = {
    masteryState: input.hasExposure ? 'exposed' : 'unseen',
    lastReviewedAt: null,
    nextReviewAt: null,
    scheduledIntervalHours: null,
    retainedStreak: 0,
    lastOutcome: null,
    promotionBlock: null,
    hasUnresolvedError: false,
  };
  let promotionEligibleAt = Infinity;
  let lastDrillAt = -Infinity;
  let pendingIndependentRecheck: 'advance' | 'restore' | null = null;
  let synonymPassStreak = 0;

  for (const event of sorted) {
    const now = event.createdAt.getTime();
    const state = result.masteryState;
    const initial = state === 'unseen' || state === 'exposed';
    const review = event.kind === 'evidence' && event.sourceType === 'review';
    const outcome = event.kind === 'conversation_error' ? 'fail' : event.outcome;
    const retryHours = review ? REVIEW_RETRY_COOLDOWN_HOURS : 0;
    result.lastReviewedAt = event.createdAt;
    result.lastOutcome = outcome;
    result.promotionBlock = null;
    result.hasUnresolvedError = errorStateChange(event) ?? result.hasUnresolvedError;

    function schedule(hours: number, extendOnly = false) {
      const next = now + hours * MS_PER_HOUR;
      if (!extendOnly || !result.nextReviewAt || next >= result.nextReviewAt.getTime()) {
        result.nextReviewAt = new Date(next);
        result.scheduledIntervalHours = hours;
      }
    }

    function resetTo(next: KnowledgeMasteryState, hours: number) {
      result.masteryState = next;
      result.retainedStreak = 0;
      pendingIndependentRecheck = null;
      promotionEligibleAt = next === 'independent' ? now + INDEPENDENT_HOURS * MS_PER_HOUR : Infinity;
      schedule(hours);
    }

    if (review && event.reviewMode === 'drill') {
      lastDrillAt = now;
      if (initial && !result.nextReviewAt) {
        if (outcome === 'partial' || (outcome === 'pass' &&
            event.targetDemonstrated !== false && !event.targetVerificationFailed)) {
          resetTo('assisted', retryHours);
        } else {
          result.masteryState = 'exposed';
        }
      }
      continue;
    }

    if (event.kind === 'conversation_error' || outcome !== 'pass') {
      synonymPassStreak = 0;
      if (outcome === 'partial' && (state === 'retained' || (state === 'independent' && !review))) {
        resetTo('independent', retryHours);
      } else {
        resetTo(initial && outcome === 'fail' ? 'exposed' : 'assisted', retryHours);
      }
      continue;
    }

    if (event.assistanceLevel !== 'none') {
      synonymPassStreak = 0;
      if (review) {
        if (state === 'retained' && event.assistanceLevel === 'hint') {
          resetTo('independent', INDEPENDENT_HOURS);
        } else {
          resetTo('assisted', retryHours);
        }
      } else if (initial || (event.sourceType === 'practice' &&
          event.assistanceLevel === 'full_reference' && state !== 'assisted')) {
        resetTo('assisted', 0);
      }
      continue;
    }

    if (event.targetVerificationFailed || event.targetDemonstrated === false) {
      if (initial) result.masteryState = 'exposed';
      if (review) {
        if (event.targetVerificationFailed) {
          schedule(retryHours, true);
        } else {
          const index = Math.min(synonymPassStreak++, SYNONYM_PASS_BACKOFF_DAYS.length - 1);
          schedule(SYNONYM_PASS_BACKOFF_DAYS[index]! * 24, true);
        }
      }
      continue;
    }

    if (review && event.reviewMode !== 'blind') {
      if (initial || state === 'assisted') {
        resetTo('assisted', retryHours);
      } else {
        schedule(INDEPENDENT_HOURS, true);
        promotionEligibleAt = Math.max(promotionEligibleAt, now + INDEPENDENT_HOURS * MS_PER_HOUR);
      }
      continue;
    }

    synonymPassStreak = 0;
    const sinceDrill = (now - lastDrillAt) / MS_PER_HOUR;
    const guarded = sinceDrill < DRILL_PROMOTION_GUARD_HOURS;
    const eligible = now >= promotionEligibleAt && !guarded;

    if (review && (state === 'independent' || state === 'retained') && !eligible) {
      result.promotionBlock = guarded ? 'recent_drill' : 'early';
    }
    if (state === 'retained') {
      // The short retest survives replay and the expiry of the initial drill guard.
      if (!review && pendingIndependentRecheck) continue;
      if (review && (guarded || (pendingIndependentRecheck && !eligible))) {
        // Decide once, before replacing the long interval with the 72h recheck.
        pendingIndependentRecheck ??= now >= promotionEligibleAt ? 'advance' : 'restore';
        schedule(INDEPENDENT_HOURS);
        promotionEligibleAt = now + INDEPENDENT_HOURS * MS_PER_HOUR;
        continue;
      }
      if (review && eligible) {
        if (pendingIndependentRecheck === 'restore') {
          result.promotionBlock = 'early';
        } else {
          result.retainedStreak = Math.min(
            result.retainedStreak + 1, RETAINED_INTERVAL_STEPS_DAYS.length,
          );
        }
        pendingIndependentRecheck = null;
      }
      const hours = RETAINED_INTERVAL_STEPS_DAYS[result.retainedStreak - 1]! * 24;
      schedule(hours, !review);
      const next = now + hours * MS_PER_HOUR;
      promotionEligibleAt = review ? next : Math.max(promotionEligibleAt, next);
    } else if (state === 'independent' && review && eligible) {
      result.masteryState = 'retained';
      result.retainedStreak = 1;
      schedule(RETAINED_REVIEW_INTERVAL_DAYS * 24);
      promotionEligibleAt = now + RETAINED_REVIEW_INTERVAL_DAYS * MS_PER_DAY;
    } else if (review && state !== 'independent' && sinceDrill < REVIEW_RETRY_COOLDOWN_HOURS) {
      result.promotionBlock = 'recent_drill';
      resetTo('assisted', retryHours);
    } else {
      resetTo('independent', INDEPENDENT_HOURS);
    }
  }
  if (
    result.masteryState === KnowledgeMasteryState.exposed &&
    !result.nextReviewAt &&
    input.firstRecallAt
  ) {
    result.nextReviewAt = input.firstRecallAt;
    result.scheduledIntervalHours = FIRST_RECALL_DELAY_HOURS;
  }
  return result;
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
    if (input.masteryState === KnowledgeMasteryState.exposed) {
      return { isDue: true, priorityRank: 4, reason: 'first_recall' };
    }
    return { isDue: true, priorityRank: 3, reason: 'scheduled_due' };
  }

  if (
    input.masteryState === KnowledgeMasteryState.independent ||
    input.masteryState === KnowledgeMasteryState.retained
  ) {
    return { isDue: false, priorityRank: 5, reason: 'mastered' };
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
