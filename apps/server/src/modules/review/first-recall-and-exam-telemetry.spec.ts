import { BadRequestException } from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationInputMode,
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  EvidenceOutcome,
  KnowledgeKind,
  KnowledgeMasteryState,
  LessonProgressStatus,
} from '@prisma/client';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import { SpeechTranscriptionService } from '../../ai/speech-transcription.service';
import { ConversationEvaluationService } from '../conversation/conversation-evaluation.service';
import {
  computeInteractionMetrics,
  mapConversationSession,
} from '../conversation/conversation.helpers';
import { ConversationService } from '../conversation/conversation.service';
import { ScenarioExamService } from '../conversation/scenario-exam.service';
import {
  classifyReviewPriority,
  deriveKnowledgeMastery,
  FIRST_RECALL_DELAY_HOURS,
  MasteryEvent,
  resolveFirstRecallAt,
  selectDailyReviewSession,
} from './mastery-rules';
import { ReviewService } from './review.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const SCENARIO_ID = '33333333-3333-4333-8333-333333333333';
const PATH_ID = '44444444-4444-4444-8444-444444444444';
const TASK_ID = '55555555-5555-4555-8555-555555555555';
const SESSION_ID = '66666666-6666-4666-8666-666666666666';
const TURN_A0 = '77777777-7777-4777-8777-777777777700';
const TURN_U1 = '77777777-7777-4777-8777-777777777701';
const TURN_A2 = '77777777-7777-4777-8777-777777777702';
const TURN_U3 = '77777777-7777-4777-8777-777777777703';
const TURN_A4 = '77777777-7777-4777-8777-777777777704';
const FOREIGN_TURN = '88888888-8888-4888-8888-888888888888';
const KI_DEMO = '99999999-9999-4999-8999-999999999901';
const KI_UNCOVERED_1 = '99999999-9999-4999-8999-999999999902';
const KI_UNCOVERED_2 = '99999999-9999-4999-8999-999999999903';
const IDEM_TURN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const IDEM_FINISH = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

const hoursAfter = (base: Date, hours: number) =>
  new Date(base.getTime() + hours * 3600_000);

describe('I12 first_recall scheduling & priority isolation', () => {
  it('resolves earliest completed lesson anchor with regenerated material safeguard', () => {
    const t0 = new Date('2026-12-10T00:00:00.000Z');
    expect(resolveFirstRecallAt([])).toBeNull();
    expect(
      resolveFirstRecallAt([
        { lessonCompletedAt: null, materialCreatedAt: t0 },
      ]),
    ).toBeNull();

    // Normal: lesson completed after material created -> completedAt + 24h
    expect(
      resolveFirstRecallAt([
        { lessonCompletedAt: hoursAfter(t0, 2), materialCreatedAt: t0 },
      ]),
    ).toEqual(hoursAfter(t0, 2 + FIRST_RECALL_DELAY_HOURS));

    // Regenerated material on already-completed lesson -> materialCreatedAt + 24h
    expect(
      resolveFirstRecallAt([
        { lessonCompletedAt: t0, materialCreatedAt: hoursAfter(t0, 72) },
      ]),
    ).toEqual(hoursAfter(t0, 72 + FIRST_RECALL_DELAY_HOURS));

    // Cross-lesson reuse -> picks earliest anchor
    expect(
      resolveFirstRecallAt([
        { lessonCompletedAt: hoursAfter(t0, 50), materialCreatedAt: t0 },
        { lessonCompletedAt: hoursAfter(t0, 10), materialCreatedAt: t0 },
      ]),
    ).toEqual(hoursAfter(t0, 10 + FIRST_RECALL_DELAY_HOURS));
  });

  it('applies firstRecallAt only to unscheduled exposed items and preserves drill sandbox', () => {
    const t0 = new Date('2026-12-10T00:00:00.000Z');
    const firstRecallAt = hoursAfter(t0, 24);

    // Unscheduled exposed item gets 24h schedule without faking lastReviewedAt
    expect(
      deriveKnowledgeMastery({ hasExposure: true, events: [], firstRecallAt }),
    ).toMatchObject({
      masteryState: KnowledgeMasteryState.exposed,
      lastReviewedAt: null,
      nextReviewAt: firstRecallAt,
      scheduledIntervalHours: 24,
    });

    // Failed drill does not erase scheduled firstRecallAt
    const failedDrill: MasteryEvent = {
      kind: 'evidence',
      id: 'd1',
      sourceType: 'review',
      reviewMode: 'drill',
      assistanceLevel: 'hint',
      outcome: 'fail',
      targetDemonstrated: false,
      createdAt: hoursAfter(t0, 2),
    };
    expect(
      deriveKnowledgeMastery({
        hasExposure: true,
        events: [failedDrill],
        firstRecallAt,
      }),
    ).toMatchObject({
      masteryState: KnowledgeMasteryState.exposed,
      nextReviewAt: firstRecallAt,
    });

    // Passing drill advances to assisted (+4h) and is not overridden by firstRecallAt
    const passingDrill: MasteryEvent = {
      ...failedDrill,
      id: 'd2',
      outcome: 'pass',
      targetDemonstrated: true,
    };
    expect(
      deriveKnowledgeMastery({
        hasExposure: true,
        events: [passingDrill],
        firstRecallAt,
      }),
    ).toMatchObject({
      masteryState: KnowledgeMasteryState.assisted,
      nextReviewAt: hoursAfter(t0, 6),
    });

    // Blind review pass transitions exposed -> independent (+3d)
    const blindPass: MasteryEvent = {
      kind: 'evidence',
      id: 'b1',
      sourceType: 'review',
      reviewMode: 'blind',
      assistanceLevel: 'none',
      outcome: 'pass',
      targetDemonstrated: true,
      createdAt: hoursAfter(t0, 25),
    };
    expect(
      deriveKnowledgeMastery({
        hasExposure: true,
        events: [blindPass],
        firstRecallAt,
      }),
    ).toMatchObject({
      masteryState: KnowledgeMasteryState.independent,
      nextReviewAt: hoursAfter(t0, 25 + 72),
    });
  });

  it('hides exposed items during 24h cooldown and ranks due first_recall as Rank 4 with daily quota protection', () => {
    const t0 = new Date('2026-12-10T00:00:00.000Z');
    const dueAt = hoursAfter(t0, 24);

    // Before 24h elapsed -> hidden
    expect(
      classifyReviewPriority({
        masteryState: KnowledgeMasteryState.exposed,
        hasUnresolvedError: false,
        nextReviewAt: dueAt,
        now: hoursAfter(t0, 12),
      }),
    ).toBeNull();

    // At 24h -> Rank 4 first_recall
    expect(
      classifyReviewPriority({
        masteryState: KnowledgeMasteryState.exposed,
        hasUnresolvedError: false,
        nextReviewAt: dueAt,
        now: dueAt,
      }),
    ).toEqual({ isDue: true, priorityRank: 4, reason: 'first_recall' });

    // Daily batch respects priority ranks 1 -> 2 -> 3 -> 4 and interleaves kind inside Rank 4
    const selected = selectDailyReviewSession(
      [
        { knowledgeItemId: 'err-1', kind: KnowledgeKind.expression, priorityRank: 1 },
        { knowledgeItemId: 'asst-1', kind: KnowledgeKind.expression, priorityRank: 2 },
        { knowledgeItemId: 'due-1', kind: KnowledgeKind.listening_intent, priorityRank: 3 },
        { knowledgeItemId: 'fr-e1', kind: KnowledgeKind.expression, priorityRank: 4 },
        { knowledgeItemId: 'fr-e2', kind: KnowledgeKind.expression, priorityRank: 4 },
        { knowledgeItemId: 'fr-l1', kind: KnowledgeKind.listening_intent, priorityRank: 4 },
      ],
      5,
    );
    expect(selected).toEqual(['err-1', 'asst-1', 'due-1', 'fr-e1', 'fr-l1']);
  });

  it('includes firstRecallCount in ReviewSummaryResponse dueBreakdown', async () => {
    const past = new Date('2026-12-09T00:00:00.000Z');
    const prisma = {
      knowledgeItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'k1',
            kind: KnowledgeKind.expression,
            expression: 'be responsible for',
            meaningZh: '负责',
            usageSlot: 'phrase',
            usageNote: '',
            masteryState: KnowledgeMasteryState.exposed,
            lastReviewedAt: null,
            nextReviewAt: past,
            updatedAt: past,
            lessonLinks: [{ lesson: { title: '介绍职责' } }],
            evidenceRecords: [],
            errorRecords: [],
          },
          {
            id: 'k2',
            kind: KnowledgeKind.listening_intent,
            expression: 'Could you walk me through that?',
            meaningZh: '请你详细讲讲',
            usageSlot: 'sentence',
            usageNote: '',
            masteryState: KnowledgeMasteryState.independent,
            lastReviewedAt: past,
            nextReviewAt: past,
            updatedAt: past,
            lessonLinks: [{ lesson: { title: '介绍职责' } }],
            evidenceRecords: [],
            errorRecords: [],
          },
        ]),
      },
      errorRecord: { findMany: jest.fn().mockResolvedValue([]) },
      userProfile: { findUnique: jest.fn().mockResolvedValue({ dailyReviewLimit: 15 }) },
      evidenceRecord: { findMany: jest.fn().mockResolvedValue([]) },
      lessonProgress: { findMany: jest.fn().mockResolvedValue([]) },
      scenario: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new ReviewService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const summary = await service.getReviewSummary(USER_ID, 480);

    expect(summary.dueCount).toBe(2);
    expect(summary.dueBreakdown).toEqual({
      recentErrorCount: 0,
      needsIndependentCount: 0,
      scheduledDueCount: 1,
      firstRecallCount: 1,
    });
  });
});

describe('I12 conversation telemetry & exam completion triggers', () => {
  function makeExamSession(mode: ConversationSessionMode, overrides: Record<string, unknown> = {}) {
    const now = new Date('2026-12-14T08:00:00.000Z');
    return {
      id: SESSION_ID,
      userId: USER_ID,
      mode,
      scenarioId: SCENARIO_ID,
      learningPathId: PATH_ID,
      lessonId: LESSON_ID,
      communicationTaskId: TASK_ID,
      idempotencyKey: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      status: ConversationSessionStatus.active,
      partnerRole: 'Interviewer',
      sceneContextZh: '技术面试场景',
      maxTurns: 8,
      turnCount: 2,
      hintCount: 0,
      maxHints: mode === ConversationSessionMode.practice ? null : 1,
      passed: null,
      highestAssistanceLevel: AssistanceLevel.none,
      summaryFeedbackJson: null,
      evidenceId: null,
      startedAt: now,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
      communicationTask: {
        id: TASK_ID,
        goalDescription: '介绍主要工作职责',
        successCriteria: '清晰说明负责模块',
      },
      lesson: {
        id: LESSON_ID,
        title: '介绍工作职责',
        summary: '说明负责的模块',
        previewExpressionsJson: [],
        path: {
          scenarioId: SCENARIO_ID,
          scenario: { title: '海外前端面试' },
          user: { profile: { selfAssessedLevel: 'intermediate' } },
        },
        materials: [
          {
            knowledgeLinks: [
              {
                knowledgeItem: {
                  id: KI_DEMO,
                  kind: KnowledgeKind.expression,
                  usageSlot: 'phrase',
                  expression: 'be responsible for',
                  meaningZh: '负责',
                },
              },
            ],
          },
        ],
      },
      turns: [
        {
          id: TURN_A0,
          turnIndex: 0,
          speaker: ConversationSpeaker.assistant,
          textEn: 'Tell me about your main responsibilities.',
          translationZh: '讲讲你的主要职责。',
          inputMode: null,
          assistanceLevel: null,
          transcriptRevealed: true,
          translationRevealed: false,
          idempotencyKey: null,
          coachHintJson: null,
          createdAt: now,
        },
        {
          id: TURN_U1,
          turnIndex: 1,
          speaker: ConversationSpeaker.user,
          textEn: "I'm responsible for maintaining the frontend platform.",
          translationZh: null,
          inputMode: ConversationInputMode.voice,
          assistanceLevel: AssistanceLevel.none,
          transcriptRevealed: false,
          translationRevealed: false,
          idempotencyKey: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
          coachHintJson: null,
          createdAt: now,
        },
        {
          id: TURN_A2,
          turnIndex: 2,
          speaker: ConversationSpeaker.assistant,
          textEn: 'What was the hardest part?',
          translationZh: '最难的部分是什么？',
          inputMode: null,
          assistanceLevel: null,
          transcriptRevealed: false,
          translationRevealed: false,
          idempotencyKey: null,
          coachHintJson: null,
          createdAt: now,
        },
        {
          id: TURN_U3,
          turnIndex: 3,
          speaker: ConversationSpeaker.user,
          textEn: 'Coordinating releases across five teams.',
          translationZh: null,
          inputMode: ConversationInputMode.text,
          assistanceLevel: AssistanceLevel.none,
          transcriptRevealed: false,
          translationRevealed: false,
          idempotencyKey: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
          coachHintJson: null,
          createdAt: now,
        },
        {
          id: TURN_A4,
          turnIndex: 4,
          speaker: ConversationSpeaker.assistant,
          textEn: 'Thanks for sharing!',
          translationZh: '感谢分享！',
          inputMode: null,
          assistanceLevel: null,
          transcriptRevealed: false,
          translationRevealed: false,
          idempotencyKey: null,
          coachHintJson: null,
          createdAt: now,
        },
      ],
      ...overrides,
    };
  }

  it('persists exam reveals monotonically, preserves completedAt on re-pass, schedules uncovered exposed items, and does not block passed', async () => {
    const existingCompletedAt = new Date('2026-12-10T08:00:00.000Z');
    const session = makeExamSession(ConversationSessionMode.lesson_exam);
    const updateTurnReveals = jest.fn().mockResolvedValue({ count: 1 });
    const upsertProgress = jest.fn().mockResolvedValue({});
    const createEvidence = jest.fn().mockResolvedValue({ id: 'ev-1' });
    const recomputeKnowledgeItem = jest.fn().mockResolvedValue(null);

    const tx = {
      conversationSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      conversationTurn: {
        updateMany: updateTurnReveals,
      },
      evidenceRecord: { create: createEvidence },
      errorRecord: { create: jest.fn().mockResolvedValue({}) },
      lessonProgress: {
        findUnique: jest.fn().mockResolvedValue({ completedAt: existingCompletedAt }),
        upsert: upsertProgress,
      },
      lessonKnowledgeItem: {
        findMany: jest.fn().mockResolvedValue([
          { knowledgeItemId: KI_UNCOVERED_1 },
          { knowledgeItemId: KI_UNCOVERED_2 },
        ]),
      },
      scenario: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };

    const prisma = {
      conversationSession: { findFirst: jest.fn().mockResolvedValue(session) },
      $transaction: (cb: (client: typeof tx) => unknown) => cb(tx),
    };
    const coach = {
      evaluateSession: jest.fn().mockResolvedValue({
        outcome: EvidenceOutcome.pass,
        overallFeedback: '表达清晰自然',
        strengths: ['说明职责'],
        checklist: [{ label: '说明职责', lessonId: null, passed: true, evidenceZh: '清晰' }],
        demonstratedKnowledgeItems: [
          {
            knowledgeItemId: KI_DEMO,
            matchedUtteranceSegment: "I'm responsible for maintaining the frontend platform.",
          },
        ],
        corrections: [],
      }),
    } as unknown as ConversationCoachService;

    const service = new ConversationEvaluationService(
      prisma as never,
      { assertAndConsume: jest.fn().mockResolvedValue(undefined) } as never,
      coach,
      { recomputeKnowledgeItem } as never,
    );

    const res = await service.finishConversation(USER_ID, SESSION_ID, {
      idempotencyKey: IDEM_FINISH,
      revealedTranscriptTurnIds: [TURN_A0],
      revealedTranslationTurnIds: [TURN_A0, FOREIGN_TURN],
    });

    // Exam still passes with hintCount = 0
    expect(res.passed).toBe(true);
    expect(res.hintCount).toBe(0);
    expect(res.interactionMetrics).toEqual({
      voiceTurnCount: 1,
      textTurnCount: 1,
      partnerTurnCount: 3,
      transcriptRevealCount: 1,
      translationRevealCount: 1,
    });

    // Scoped updateMany only targets assistant turns inside this session
    expect(updateTurnReveals).toHaveBeenCalledWith({
      where: {
        sessionId: SESSION_ID,
        speaker: ConversationSpeaker.assistant,
        id: { in: [TURN_A0] },
      },
      data: { transcriptRevealed: true },
    });
    expect(updateTurnReveals).toHaveBeenCalledWith({
      where: {
        sessionId: SESSION_ID,
        speaker: ConversationSpeaker.assistant,
        id: { in: [TURN_A0, FOREIGN_TURN] },
      },
      data: { translationRevealed: true },
    });

    // Existing completedAt preserved on re-pass
    expect(upsertProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {
          status: LessonProgressStatus.completed,
          completedAt: existingCompletedAt,
        },
      }),
    );

    // Evidence feedbackJson carries interactionMetrics
    expect(createEvidence).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          feedbackJson: expect.objectContaining({
            interactionMetrics: res.interactionMetrics,
          }),
        }),
      }),
    );

    // Both demonstrated item and uncovered exposed lesson items get recomputed
    const recomputedIds = recomputeKnowledgeItem.mock.calls.map((c) => c[2]);
    expect(recomputedIds).toEqual(
      expect.arrayContaining([KI_DEMO, KI_UNCOVERED_1, KI_UNCOVERED_2]),
    );
  });

  it('ignores transcript reveals in practice mode and rejects invalid turn IDs', async () => {
    const session = makeExamSession(ConversationSessionMode.practice);
    const updateTurnReveals = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      conversationSession: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      conversationTurn: {
        updateMany: updateTurnReveals,
        create: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'new-u',
            turnIndex: 5,
            speaker: ConversationSpeaker.user,
            textEn: 'Sure, let me explain.',
            translationZh: null,
            inputMode: ConversationInputMode.voice,
            assistanceLevel: AssistanceLevel.none,
            transcriptRevealed: false,
            translationRevealed: false,
            coachHintJson: null,
            createdAt: new Date(),
          })
          .mockResolvedValueOnce({
            id: 'new-a',
            turnIndex: 6,
            speaker: ConversationSpeaker.assistant,
            textEn: 'Go ahead.',
            translationZh: '请说。',
            inputMode: null,
            assistanceLevel: null,
            transcriptRevealed: false,
            translationRevealed: false,
            coachHintJson: null,
            createdAt: new Date(),
          }),
      },
    };
    const prisma = {
      conversationSession: { findFirst: jest.fn().mockResolvedValue(session) },
      $transaction: (cb: (client: typeof tx) => unknown) => cb(tx),
    };
    const coach = {
      generateReply: jest.fn().mockResolvedValue({
        replyEn: 'Go ahead.',
        translationZh: '请说。',
        taskGoalReached: false,
        shouldWrapUp: false,
        nextTurnAssist: {
          hintKeywords: ['module'],
          hintPattern: 'I worked on ___',
          fullReferenceEn: 'I worked on the module.',
        },
      }),
    } as unknown as ConversationCoachService;

    const service = new ConversationService(
      prisma as never,
      { assertAndConsume: jest.fn().mockResolvedValue(undefined) } as never,
      coach,
      {} as ScenarioExamService,
      {} as ConversationEvaluationService,
      {} as SpeechTranscriptionService,
    );

    // Invalid UUID rejected
    await expect(
      service.submitTurn(USER_ID, SESSION_ID, {
        textEn: 'Sure, let me explain.',
        inputMode: 'voice',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_TURN,
        revealedTranscriptTurnIds: ['not-a-uuid'],
      }),
    ).rejects.toThrow(BadRequestException);

    // Practice mode ignores transcript reveals, counts translation reveals
    const res = await service.submitTurn(USER_ID, SESSION_ID, {
      textEn: 'Sure, let me explain.',
      inputMode: 'voice',
      assistanceLevel: 'none',
      idempotencyKey: IDEM_TURN,
      revealedTranscriptTurnIds: [TURN_A0],
      revealedTranslationTurnIds: [TURN_A2],
    });
    expect(res.session.interactionMetrics).toEqual({
      voiceTurnCount: 2,
      textTurnCount: 1,
      partnerTurnCount: 4,
      transcriptRevealCount: 0,
      translationRevealCount: 1,
    });
    expect(updateTurnReveals).toHaveBeenCalledTimes(1);
    expect(updateTurnReveals).toHaveBeenCalledWith({
      where: {
        sessionId: SESSION_ID,
        speaker: ConversationSpeaker.assistant,
        id: { in: [TURN_A2] },
      },
      data: { translationRevealed: true },
    });
  });

  it('derives interactionMetrics dynamically for historical completed sessions without stored metrics', () => {
    const legacySession = makeExamSession(ConversationSessionMode.lesson_exam, {
      status: ConversationSessionStatus.completed,
      evidenceId: 'legacy-ev',
      summaryFeedbackJson: {
        outcome: EvidenceOutcome.pass,
        overallFeedback: '历史成绩',
        strengths: ['好'],
        checklist: [],
        demonstratedKnowledgeItemIds: [],
        demonstratedItems: [],
        corrections: [],
      },
    });
    legacySession.turns[0]!.transcriptRevealed = false;

    const mapped = mapConversationSession(legacySession);
    expect(mapped.interactionMetrics).toEqual({
      voiceTurnCount: 1,
      textTurnCount: 1,
      partnerTurnCount: 3,
      transcriptRevealCount: 0,
      translationRevealCount: 0,
    });
    expect(
      computeInteractionMetrics(ConversationSessionMode.practice, legacySession.turns),
    ).toMatchObject({ transcriptRevealCount: 0 });
  });
});
