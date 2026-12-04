import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeMasteryState,
} from '@prisma/client';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const INDEPENDENT_REVIEW_INTERVAL_DAYS = 3;
export const RETAINED_REVIEW_INTERVAL_DAYS = 7;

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
  lastOutcome: EvidenceOutcome | null;
  hasUnresolvedError: boolean;
}

export function deriveKnowledgeMastery(input: {
  hasExposure: boolean;
  events: MasteryEvent[];
}): DerivedKnowledgeMastery {
  let state: KnowledgeMasteryState = input.hasExposure
    ? KnowledgeMasteryState.exposed
    : KnowledgeMasteryState.unseen;

  if (input.events.length === 0) {
    return {
      masteryState: state,
      lastReviewedAt: null,
      nextReviewAt: null,
      lastOutcome: null,
      hasUnresolvedError: false,
    };
  }

  const sorted = [...input.events].sort((a, b) => {
    const diff = a.createdAt.getTime() - b.createdAt.getTime();
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  let lastOutcome: EvidenceOutcome | null = null;
  let hasUnresolvedError = false;

  for (const event of sorted) {
    if (event.kind === 'conversation_error') {
      hasUnresolvedError = true;
      if (
        state === KnowledgeMasteryState.independent ||
        state === KnowledgeMasteryState.retained
      ) {
        state = KnowledgeMasteryState.assisted;
      } else if (state === KnowledgeMasteryState.unseen) {
        state = KnowledgeMasteryState.exposed;
      }
      continue;
    }

    lastOutcome = event.outcome;

    if (event.outcome === EvidenceOutcome.pass) {
      if (event.assistanceLevel === AssistanceLevel.none) {
        hasUnresolvedError = false;
        if (
          event.sourceType === EvidenceSourceType.review &&
          (state === KnowledgeMasteryState.independent ||
            state === KnowledgeMasteryState.retained)
        ) {
          state = KnowledgeMasteryState.retained;
        } else if (state !== KnowledgeMasteryState.retained) {
          state = KnowledgeMasteryState.independent;
        }
      } else {
        // Hard invariant: hint / full_reference can never promote to independent or retained.
        if (
          state === KnowledgeMasteryState.unseen ||
          state === KnowledgeMasteryState.exposed
        ) {
          state = KnowledgeMasteryState.assisted;
        } else if (
          event.sourceType === EvidenceSourceType.review &&
          event.assistanceLevel === AssistanceLevel.full_reference
        ) {
          state = KnowledgeMasteryState.assisted;
        }
      }
      continue;
    }

    if (event.outcome === EvidenceOutcome.partial) {
      hasUnresolvedError = true;
      if (
        state === KnowledgeMasteryState.unseen ||
        state === KnowledgeMasteryState.exposed
      ) {
        state = KnowledgeMasteryState.assisted;
      } else if (state === KnowledgeMasteryState.retained) {
        state = KnowledgeMasteryState.independent;
      } else if (
        state === KnowledgeMasteryState.independent &&
        event.sourceType === EvidenceSourceType.review
      ) {
        state = KnowledgeMasteryState.assisted;
      }
      continue;
    }

    // fail
    hasUnresolvedError = true;
    if (state === KnowledgeMasteryState.unseen) {
      state = KnowledgeMasteryState.exposed;
    } else if (
      state === KnowledgeMasteryState.independent ||
      state === KnowledgeMasteryState.retained
    ) {
      state = KnowledgeMasteryState.assisted;
    }
  }

  const lastEvent = sorted[sorted.length - 1]!;
  const lastReviewedAt = lastEvent.createdAt;
  const nextReviewAt = computeNextReviewAt(
    state,
    lastEvent,
    lastReviewedAt,
  );

  return {
    masteryState: state,
    lastReviewedAt,
    nextReviewAt,
    lastOutcome,
    hasUnresolvedError,
  };
}

function computeNextReviewAt(
  state: KnowledgeMasteryState,
  lastEvent: MasteryEvent,
  referenceTime: Date,
): Date | null {
  if (lastEvent.kind === 'conversation_error') {
    return referenceTime;
  }

  if (
    lastEvent.outcome === EvidenceOutcome.fail ||
    lastEvent.outcome === EvidenceOutcome.partial ||
    state === KnowledgeMasteryState.assisted
  ) {
    return referenceTime;
  }

  if (state === KnowledgeMasteryState.independent) {
    return new Date(
      referenceTime.getTime() + INDEPENDENT_REVIEW_INTERVAL_DAYS * MS_PER_DAY,
    );
  }

  if (state === KnowledgeMasteryState.retained) {
    return new Date(
      referenceTime.getTime() + RETAINED_REVIEW_INTERVAL_DAYS * MS_PER_DAY,
    );
  }

  return null;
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
