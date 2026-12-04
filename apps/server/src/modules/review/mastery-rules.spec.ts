import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeMasteryState,
} from '@prisma/client';
import {
  classifyReviewPriority,
  deriveKnowledgeMastery,
  deriveTaskMastery,
  INDEPENDENT_REVIEW_INTERVAL_DAYS,
  RETAINED_REVIEW_INTERVAL_DAYS,
} from './mastery-rules';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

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
          assistanceLevel: AssistanceLevel.hint,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
      ],
    });

    expect(withFullRef.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(withFullRef.nextReviewAt).toEqual(t2);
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
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
        {
          kind: 'evidence',
          id: 'e3',
          sourceType: EvidenceSourceType.review,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.fail,
          createdAt: t3,
        },
      ],
    });
    expect(failDemote.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(failDemote.nextReviewAt).toEqual(t3);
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
          assistanceLevel: AssistanceLevel.full_reference,
          outcome: EvidenceOutcome.pass,
          createdAt: t2,
        },
      ],
    });
    expect(fullRefReviewDemote.masteryState).toBe(KnowledgeMasteryState.assisted);
    expect(fullRefReviewDemote.nextReviewAt).toEqual(t2);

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
});
