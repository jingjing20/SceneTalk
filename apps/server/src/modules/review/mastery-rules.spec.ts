import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
} from '@prisma/client';
import {
  classifyReviewPriority,
  computeStreakDays,
  deriveKnowledgeMastery,
  deriveTaskMastery,
  INDEPENDENT_REVIEW_INTERVAL_DAYS,
  RETAINED_INTERVAL_STEPS_DAYS,
  RETAINED_REVIEW_INTERVAL_DAYS,
  REVIEW_RETRY_COOLDOWN_HOURS,
  selectDailyReviewSession,
} from './mastery-rules';

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

describe('mastery-rules (deterministic state derivation)', () => {
  const t1 = new Date('2026-12-01T10:00:00.000Z');
  const t2 = new Date('2026-12-02T10:00:00.000Z');
  const t3 = new Date('2026-12-05T10:00:00.000Z');
  const t4 = new Date('2026-12-06T10:00:00.000Z');

  it('caps pass with hint or full_reference at assisted and never promotes to independent', () => {
    const withFullRef = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.full_reference,
          outcome: EvidenceOutcome.pass,
          createdAt: t1,
        },
        {
          kind: 'evidence',
          id: 'e2',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.hint,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
      ],
    });

    expect(withFullRef.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(withFullRef.scheduledIntervalHours).toBe(REVIEW_RETRY_COOLDOWN_HOURS);
    expect(withFullRef.nextReviewAt).toEqual(
      new Date(t2.getTime() + REVIEW_RETRY_COOLDOWN_HOURS * MS_PER_HOUR),
    );
  });

  it('promotes exposed -> assisted -> independent (+3d) -> retained (+7d) cleanly', () => {
    const independent = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.full_reference,
          outcome: EvidenceOutcome.pass,
          createdAt: t1,
        },
        {
          kind: 'evidence',
          id: 'e2',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
      ],
    });

    expect(independent.masteryState).toBe(KnowledgeMasteryState.independent);
    expect(independent.nextReviewAt?.getTime()).toBe(
      t2.getTime() + INDEPENDENT_REVIEW_INTERVAL_DAYS * MS_PER_DAY,
    );

    const retained = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t1,
        },
        {
          kind: 'evidence',
          id: 'e2',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t3,
        },
      ],
    });

    expect(retained.masteryState).toBe(KnowledgeMasteryState.retained);
    expect(retained.nextReviewAt?.getTime()).toBe(
      t3.getTime() + RETAINED_REVIEW_INTERVAL_DAYS * MS_PER_DAY,
    );
  });

  it('demotes retained/independent back to assisted on review fail, review full_reference, or conversation error', () => {
    const failDemote = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t1,
        },
        {
          kind: 'evidence',
          id: 'e2',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
        {
          kind: 'evidence',
          id: 'e3',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.fail,
          createdAt: t3,
        },
      ],
    });
    expect(failDemote.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(failDemote.scheduledIntervalHours).toBe(REVIEW_RETRY_COOLDOWN_HOURS);
    expect(failDemote.nextReviewAt).toEqual(
      new Date(t3.getTime() + REVIEW_RETRY_COOLDOWN_HOURS * MS_PER_HOUR),
    );
    expect(failDemote.hasUnresolvedError).toBe(true);

    const fullRefReviewDemote = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t1,
        },
        {
          kind: 'evidence',
          id: 'e2',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.full_reference,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
      ],
    });
    expect(fullRefReviewDemote.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(fullRefReviewDemote.scheduledIntervalHours).toBe(
      REVIEW_RETRY_COOLDOWN_HOURS,
    );
    expect(fullRefReviewDemote.nextReviewAt).toEqual(
      new Date(t2.getTime() + REVIEW_RETRY_COOLDOWN_HOURS * MS_PER_HOUR),
    );

    const convErrorDemote = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t1,
        },
        {
          kind: 'conversation_error',
          id: 'err1',
          createdAt: t4,
        },
      ],
    });
    expect(convErrorDemote.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(convErrorDemote.nextReviewAt).toEqual(t4);
    expect(convErrorDemote.hasUnresolvedError).toBe(true);
  });

  it('derives communication task mastery distinguishing assisted vs independent', () => {
    expect(deriveTaskMastery([])).toBe('not_practiced');
    expect(
      deriveTaskMastery([
        { outcome: EvidenceOutcome.fail, assistanceLevel: AssistanceLevel.none },
      ]),
    ).toBe('needs_retry');
    expect(
      deriveTaskMastery([
        { outcome: EvidenceOutcome.pass, assistanceLevel: AssistanceLevel.hint },
      ]),
    ).toBe('assisted');
    expect(
      deriveTaskMastery([
        { outcome: EvidenceOutcome.pass, assistanceLevel: AssistanceLevel.full_reference },
      ]),
    ).toBe('assisted');
    expect(
      deriveTaskMastery([
        { outcome: EvidenceOutcome.pass, assistanceLevel: AssistanceLevel.hint },
        { outcome: EvidenceOutcome.pass, assistanceLevel: AssistanceLevel.none },
      ]),
    ).toBe('independent');
  });

  it('orders due queue priorities: recent_error < needs_independent < scheduled_due', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const errItem = classifyReviewPriority({
      masteryState: KnowledgeMasteryState.assisted,
      hasUnresolvedError: true,
      nextReviewAt: t3,
      now,
    });
    const assistedItem = classifyReviewPriority({
      masteryState: KnowledgeMasteryState.assisted,
      hasUnresolvedError: false,
      nextReviewAt: t3,
      now,
    });
    const scheduledDue = classifyReviewPriority({
      masteryState: KnowledgeMasteryState.independent,
      hasUnresolvedError: false,
      nextReviewAt: t3,
      now,
    });

    expect(errItem?.reason).toBe('recent_error');
    expect(assistedItem?.reason).toBe('needs_independent');
    expect(scheduledDue?.reason).toBe('scheduled_due');
    expect(errItem!.priorityRank).toBeLessThan(assistedItem!.priorityRank);
    expect(assistedItem!.priorityRank).toBeLessThan(scheduledDue!.priorityRank);
  });

  it('progresses intervals 3d -> 7d -> 14d -> 30d -> 60d (capped) on due clean reviews', () => {
    const t0 = new Date('2026-01-01T08:00:00.000Z');
    const step1At = new Date(t0.getTime() + 3 * MS_PER_DAY);
    const step2At = new Date(step1At.getTime() + 7 * MS_PER_DAY);
    const step3At = new Date(step2At.getTime() + 14 * MS_PER_DAY);
    const step4At = new Date(step3At.getTime() + 30 * MS_PER_DAY);
    const step5At = new Date(step4At.getTime() + 60 * MS_PER_DAY);

    const events = [
      {
        kind: 'evidence' as const,
        id: 'e0',
        sourceType: EvidenceSourceType.practice,
        assistanceLevel: AssistanceLevel.none,
        outcome: EvidenceOutcome.pass,
        createdAt: t0,
      },
      {
        kind: 'evidence' as const,
        id: 'e1',
        sourceType: EvidenceSourceType.review,
        reviewMode: 'blind' as const,
        assistanceLevel: AssistanceLevel.none,
        outcome: EvidenceOutcome.pass,
        createdAt: step1At,
      },
      {
        kind: 'evidence' as const,
        id: 'e2',
        sourceType: EvidenceSourceType.review,
        reviewMode: 'blind' as const,
        assistanceLevel: AssistanceLevel.none,
        outcome: EvidenceOutcome.pass,
        createdAt: step2At,
      },
      {
        kind: 'evidence' as const,
        id: 'e3',
        sourceType: EvidenceSourceType.review,
        reviewMode: 'blind' as const,
        assistanceLevel: AssistanceLevel.none,
        outcome: EvidenceOutcome.pass,
        createdAt: step3At,
      },
      {
        kind: 'evidence' as const,
        id: 'e4',
        sourceType: EvidenceSourceType.review,
        reviewMode: 'blind' as const,
        assistanceLevel: AssistanceLevel.none,
        outcome: EvidenceOutcome.pass,
        createdAt: step4At,
      },
      {
        kind: 'evidence' as const,
        id: 'e5',
        sourceType: EvidenceSourceType.review,
        reviewMode: 'blind' as const,
        assistanceLevel: AssistanceLevel.none,
        outcome: EvidenceOutcome.pass,
        createdAt: step5At,
      },
    ];

    const expectedDays = [3, ...RETAINED_INTERVAL_STEPS_DAYS, 60];
    for (let i = 0; i < events.length; i += 1) {
      const derived = deriveKnowledgeMastery({
        hasExposure: true,
        events: events.slice(0, i + 1),
      });
      expect(derived.scheduledIntervalHours).toBe(expectedDays[i]! * 24);
      expect(derived.nextReviewAt?.getTime()).toBe(
        events[i]!.createdAt.getTime() + expectedDays[i]! * MS_PER_DAY,
      );
    }
  });

  it('does not advance retained interval step on early review before due date', () => {
    const t0 = new Date('2026-01-01T08:00:00.000Z');
    const firstRetainedAt = new Date(t0.getTime() + 3 * MS_PER_DAY);
    const earlyReviewAt = new Date(firstRetainedAt.getTime() + 2 * MS_PER_DAY);

    const derived = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e0',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t0,
        },
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: firstRetainedAt,
        },
        {
          kind: 'evidence',
          id: 'e2',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: earlyReviewAt,
        },
      ],
    });

    expect(derived.masteryState).toBe(KnowledgeMasteryState.retained);
    expect(derived.retainedStreak).toBe(1);
    expect(derived.scheduledIntervalHours).toBe(7 * 24);
    expect(derived.nextReviewAt).toEqual(
      new Date(earlyReviewAt.getTime() + 7 * MS_PER_DAY),
    );
  });

  it('hides review-failed item during 4h cooldown and restores it at priority 1 once cooldown expires', () => {
    const failedAt = new Date('2026-12-10T10:00:00.000Z');
    const derived = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind' as const,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.fail,
          createdAt: failedAt,
        },
      ],
    });

    expect(derived.scheduledIntervalHours).toBe(4);
    const duringCooldown = classifyReviewPriority({
      masteryState: derived.masteryState,
      hasUnresolvedError: derived.hasUnresolvedError,
      nextReviewAt: derived.nextReviewAt,
      now: new Date(failedAt.getTime() + 1 * MS_PER_HOUR),
    });
    expect(duringCooldown).toBeNull();

    const afterCooldown = classifyReviewPriority({
      masteryState: derived.masteryState,
      hasUnresolvedError: derived.hasUnresolvedError,
      nextReviewAt: derived.nextReviewAt,
      now: new Date(failedAt.getTime() + 4 * MS_PER_HOUR),
    });
    expect(afterCooldown).toEqual({
      isDue: true,
      priorityRank: 1,
      reason: 'recent_error',
    });
  });

  it('keeps practice failures immediately due without applying review cooldown', () => {
    const failedAt = new Date('2026-12-10T10:00:00.000Z');
    const derived = deriveKnowledgeMastery({
      hasExposure: true,
      events: [
        {
          kind: 'evidence',
          id: 'e1',
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.fail,
          createdAt: failedAt,
        },
      ],
    });

    expect(derived.scheduledIntervalHours).toBe(0);
    expect(derived.nextReviewAt).toEqual(failedAt);
  });

  it('interleaves expression and listening_intent within priority tiers in selectDailyReviewSession', () => {
    const items = [
      { knowledgeItemId: 'e1', kind: KnowledgeKind.expression, priorityRank: 1 },
      { knowledgeItemId: 'e2', kind: KnowledgeKind.expression, priorityRank: 1 },
      { knowledgeItemId: 'e3', kind: KnowledgeKind.expression, priorityRank: 1 },
      { knowledgeItemId: 'l1', kind: KnowledgeKind.listening_intent, priorityRank: 1 },
      { knowledgeItemId: 'l2', kind: KnowledgeKind.listening_intent, priorityRank: 1 },
      { knowledgeItemId: 'e4', kind: KnowledgeKind.expression, priorityRank: 2 },
      { knowledgeItemId: 'l3', kind: KnowledgeKind.listening_intent, priorityRank: 2 },
    ];

    const session = selectDailyReviewSession(items, 6);
    expect(session).toEqual(['e1', 'l1', 'e2', 'l2', 'e3', 'e4']);
  });

  it('computes streakDays accurately in user local timezone and preserves yesterday streak', () => {
    const tz = 480; // UTC+8
    const now = new Date('2026-12-11T02:00:00.000Z'); // 2026-12-11 10:00 CST

    // Active yesterday (2026-12-10 23:00 CST = 2026-12-10T15:00Z) and day before
    const yesterdayOnly = computeStreakDays(
      [
        new Date('2026-12-10T15:00:00.000Z'),
        new Date('2026-12-09T04:00:00.000Z'),
      ],
      now,
      tz,
    );
    expect(yesterdayOnly).toBe(2);

    // Active today (2026-12-11 00:30 CST = 2026-12-10T16:30Z) + yesterday
    const withToday = computeStreakDays(
      [
        new Date('2026-12-10T16:30:00.000Z'),
        new Date('2026-12-10T15:00:00.000Z'),
        new Date('2026-12-09T04:00:00.000Z'),
      ],
      now,
      tz,
    );
    expect(withToday).toBe(3);

    // Last active 2 days ago -> streak broken
    const broken = computeStreakDays(
      [new Date('2026-12-09T04:00:00.000Z')],
      now,
      tz,
    );
    expect(broken).toBe(0);
  });
});
