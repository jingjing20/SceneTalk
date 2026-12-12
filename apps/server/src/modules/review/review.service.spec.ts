import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  LessonProgressStatus,
  LessonSection,
} from '@prisma/client';
import { SpeechTranscriptionService } from '../../ai/speech-transcription.service';
import {
  ExpressionReviewPromptResponse,
  ReviewService,
} from './review.service';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const K_ID = '33333333-3333-4333-8333-333333333333';
const IDEM_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('ReviewService (I5)', () => {
  const createDeps = () => {
    const prisma: any = {
      knowledgeItem: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
      },
      userProfile: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      lessonProgress: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      scenario: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      evidenceRecord: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      errorRecord: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(
      async (cb: (tx: any) => Promise<unknown>) => cb(prisma),
    );

    const aiQuota = {
      assertAndConsume: jest.fn().mockResolvedValue(undefined),
    };
    const promptGenerator = { generate: jest.fn() };
    const evaluator = { evaluate: jest.fn() };
    const masteryDerivation = {
      recomputeKnowledgeItem: jest.fn(),
    };
    const sttClient = { transcribe: jest.fn() };
    const speechTranscription = new SpeechTranscriptionService(
      aiQuota as any,
      sttClient,
    );
    const cacheStore = new Map<string, string>();
    const redisClient = {
      status: 'ready',
      connect: jest.fn().mockResolvedValue(undefined),
      get: jest.fn(async (key: string) => cacheStore.get(key) ?? null),
      set: jest.fn(async (key: string, value: string) => {
        cacheStore.set(key, value);
        return 'OK';
      }),
      del: jest.fn(async (key: string) => (cacheStore.delete(key) ? 1 : 0)),
    };
    const redis = {
      getClient: () => redisClient,
    };

    const service = new ReviewService(
      prisma,
      aiQuota as any,
      promptGenerator as any,
      evaluator as any,
      masteryDerivation as any,
      speechTranscription,
      redis as any,
    );

    return {
      prisma,
      aiQuota,
      promptGenerator,
      evaluator,
      masteryDerivation,
      sttClient,
      redisClient,
      cacheStore,
      service,
    };
  };

  it('enforces idempotency on duplicate review attempt without calling evaluator twice', async () => {
    const { prisma, evaluator, service } = createDeps();
    const now = new Date('2026-12-04T06:00:00.000Z');

    prisma.knowledgeItem.findFirst.mockResolvedValue({
      id: K_ID,
      userId: USER_A,
      expression: "I'm staying here for a week.",
      masteryState: KnowledgeMasteryState.independent,
      nextReviewAt: now,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [],
    });

    prisma.evidenceRecord.findUnique.mockResolvedValue({
      id: 'ev-existing',
      outcome: EvidenceOutcome.pass,
      assistanceLevel: AssistanceLevel.none,
      userAnswer: "I'm staying here for five days.",
      feedbackJson: {
        overallFeedback: '表达自然准确！',
        naturalRewrite: "I'm staying here for five days.",
        corrections: [],
        previousMasteryState: KnowledgeMasteryState.assisted,
        newMasteryState: KnowledgeMasteryState.independent,
        nextReviewAt: now.toISOString(),
      },
      createdAt: now,
    });

    const result = await service.submitReviewAttempt(USER_A, K_ID, {
      itemType: 'speaking_recall',
      promptZh: '告诉前台你打算在京都待五天。',
      referenceAnswerEn: "I'm staying here for five days.",
      userAnswer: "I'm staying here for five days.",
      assistanceLevel: 'none',
      idempotencyKey: IDEM_1,
    });

    expect(result.evidenceId).toBe('ev-existing');
    expect(result.previousMasteryState).toBe(KnowledgeMasteryState.assisted);
    expect(result.newMasteryState).toBe(KnowledgeMasteryState.independent);
    expect(evaluator.evaluate).not.toHaveBeenCalled();
    expect(prisma.evidenceRecord.create).not.toHaveBeenCalled();
  });

  it('writes review evidence and returns deterministic mastery transition', async () => {
    const { prisma, evaluator, masteryDerivation, service } = createDeps();
    const now = new Date('2026-12-04T06:00:00.000Z');
    const nextReview = new Date('2026-12-07T06:00:00.000Z');

    prisma.knowledgeItem.findFirst.mockResolvedValue({
      id: K_ID,
      userId: USER_A,
      expression: "I'm staying here for five days.",
      usageSlot: 'sentence',
      masteryState: KnowledgeMasteryState.assisted,
      nextReviewAt: now,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [{ lesson: { id: 'lesson-1', title: '入境审查', communicationTask: { id: 'task-1', goalDescription: '说明停留天数' } } }],
    });
    prisma.evidenceRecord.findUnique.mockResolvedValue(null);
    evaluator.evaluate.mockResolvedValue({
      outcome: 'pass',
      usedTargetExpression: true,
      matchedUserSegment: "I'm staying here for five days.",
      overallFeedback: '无提示表达非常准确！',
      naturalRewrite: "I'm staying here for five days.",
      corrections: [],
    });
    prisma.evidenceRecord.create.mockResolvedValue({
      id: 'ev-new',
      outcome: EvidenceOutcome.pass,
      assistanceLevel: AssistanceLevel.none,
      userAnswer: "I'm staying here for five days.",
      createdAt: now,
    });
    prisma.evidenceRecord.update.mockResolvedValue({});
    masteryDerivation.recomputeKnowledgeItem.mockResolvedValue({
      previousMasteryState: KnowledgeMasteryState.assisted,
      newMasteryState: KnowledgeMasteryState.independent,
      lastReviewedAt: now,
      nextReviewAt: nextReview,
    });

    const result = await service.submitReviewAttempt(USER_A, K_ID, {
      reviewMode: 'blind',
      itemType: 'speaking_recall',
      promptZh: '告诉前台你打算在京都待五天。',
      referenceAnswerEn: "I'm staying here for five days.",
      userAnswer: "I'm staying here for five days.",
      assistanceLevel: 'none',
      idempotencyKey: IDEM_1,
    });

    expect(prisma.evidenceRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind',
          targetDemonstrated: true,
          knowledgeItemId: K_ID,
          assistanceLevel: AssistanceLevel.none,
        }),
      }),
    );
    expect(result.previousMasteryState).toBe(KnowledgeMasteryState.assisted);
    expect(result.newMasteryState).toBe(KnowledgeMasteryState.independent);
    expect(result.nextReviewAt).toBe(nextReview.toISOString());
  });

  it('orders review queue by recent_error -> needs_independent -> scheduled_due and separates masteredItems', async () => {
    const { prisma, service } = createDeps();
    const past = new Date(Date.now() - 3600_000);
    const future = new Date(Date.now() + 3 * 24 * 3600_000);

    prisma.knowledgeItem.findMany.mockResolvedValue([
      {
        id: 'k-assisted',
        expression: 'Here is my passport.',
        meaningZh: '这是我的护照。',
        usageSlot: KnowledgeUsageSlot.sentence,
        usageNote: '递护照时使用',
        masteryState: KnowledgeMasteryState.assisted,
        lastReviewedAt: past,
        nextReviewAt: past,
        updatedAt: past,
        lessonLinks: [{ lesson: { title: '入境审查' } }],
        evidenceRecords: [
          {
            outcome: EvidenceOutcome.pass,
            assistanceLevel: AssistanceLevel.full_reference,
            createdAt: past,
          },
        ],
        errorRecords: [],
      },
      {
        id: 'k-error',
        expression: "I'm staying here for a week.",
        meaningZh: '我将在这里待一周。',
        usageSlot: KnowledgeUsageSlot.sentence,
        usageNote: '说明停留天数',
        masteryState: KnowledgeMasteryState.assisted,
        lastReviewedAt: past,
        nextReviewAt: past,
        updatedAt: past,
        lessonLinks: [{ lesson: { title: '入境审查' } }],
        evidenceRecords: [
          {
            outcome: EvidenceOutcome.partial,
            assistanceLevel: AssistanceLevel.none,
            createdAt: past,
          },
        ],
        errorRecords: [
          {
            errorCategory: 'grammar',
            wrongText: 'I am stay here',
            correctedText: "I'm staying here",
            reasonZh: '时态错误',
            createdAt: past,
          },
        ],
      },
      {
        id: 'k-mastered',
        expression: 'A table for two, please.',
        meaningZh: '请给两位安排一张桌子。',
        usageSlot: KnowledgeUsageSlot.sentence,
        usageNote: '餐厅进门时使用',
        masteryState: KnowledgeMasteryState.independent,
        lastReviewedAt: past,
        nextReviewAt: future,
        updatedAt: past,
        lessonLinks: [{ lesson: { title: '餐厅点餐' } }],
        evidenceRecords: [
          {
            outcome: EvidenceOutcome.pass,
            assistanceLevel: AssistanceLevel.none,
            createdAt: past,
          },
        ],
        errorRecords: [],
      },
    ]);

    const queue = await service.getReviewQueue(USER_A);
    expect(queue.dueItems.map((i) => i.knowledgeItemId)).toEqual([
      'k-error',
      'k-assisted',
    ]);
    expect(queue.dueItems[0]?.priorityReason).toBe('recent_error');
    expect(queue.dueItems[1]?.priorityReason).toBe('needs_independent');
    expect(queue.masteredItems.map((i) => i.knowledgeItemId)).toEqual([
      'k-mastered',
    ]);
  });

  it('enforces user isolation with 404 on prompt and attempt endpoints', async () => {
    const { prisma, service } = createDeps();
    prisma.knowledgeItem.findFirst.mockResolvedValue(null);

    await expect(
      service.generateReviewPrompt(USER_B, K_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.submitReviewAttempt(USER_B, K_ID, {
        itemType: 'speaking_recall',
        promptZh: '测试情境提示文案。',
        referenceAnswerEn: 'Here is my passport.',
        userAnswer: 'Here is my passport.',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_1,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('I6 transcribes review voice audio with user ownership check and zero DB writes', async () => {
    const { prisma, sttClient, service } = createDeps();
    const validAudio = {
      buffer: Buffer.from('fake-m4a'),
      originalname: 'review.m4a',
      mimetype: 'audio/mp4',
      size: 8,
    };

    prisma.knowledgeItem.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.transcribeReviewAudio(USER_B, K_ID, validAudio),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(sttClient.transcribe).not.toHaveBeenCalled();

    prisma.knowledgeItem.findFirst.mockResolvedValueOnce({ id: K_ID });
    sttClient.transcribe.mockResolvedValueOnce({
      transcript: 'Here is my passport.',
      durationMs: 1200,
      model: 'FunAudioLLM/SenseVoiceSmall',
    });

    const result = await service.transcribeReviewAudio(USER_A, K_ID, validAudio);
    expect(result).toEqual({
      transcript: 'Here is my passport.',
      durationMs: 1200,
      model: 'FunAudioLLM/SenseVoiceSmall',
    });
    expect(prisma.evidenceRecord.create).not.toHaveBeenCalled();
  });

  it('reuses cached review prompt until an attempt is submitted, then invalidates cache', async () => {
    const {
      prisma,
      aiQuota,
      promptGenerator,
      evaluator,
      masteryDerivation,
      service,
    } = createDeps();
    const now = new Date('2026-12-09T07:00:00.000Z');
    const knowledgeFixture = {
      id: K_ID,
      userId: USER_A,
      expression: 'Here is my passport.',
      usageSlot: KnowledgeUsageSlot.sentence,
      meaningZh: '这是我的护照。',
      usageNote: '递交证件常用表达',
      exampleEn: 'Here is my passport.',
      masteryState: KnowledgeMasteryState.assisted,
      nextReviewAt: now,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [
        {
          lesson: {
            id: 'lesson-1',
            title: '入境审查',
            communicationTask: { id: 'task-1', goalDescription: '出示护照' },
          },
        },
      ],
      errorRecords: [],
    };
    prisma.knowledgeItem.findFirst.mockResolvedValue(knowledgeFixture);
    promptGenerator.generate
      .mockResolvedValueOnce({
        itemType: 'speaking_recall',
        promptZh: '在酒店前台办理入住时递上你的护照。',
        partnerLineEn: null,
        hintKeywords: ['here is', 'passport'],
        hintPattern: 'Here is my ...',
        referenceAnswerEn: 'Here is my passport.',
      })
      .mockResolvedValueOnce({
        itemType: 'listening_response',
        promptZh: '租车柜台请出示护照，自然递给对方。',
        partnerLineEn: 'Could I see your passport, please?',
        hintKeywords: ['sure', 'passport'],
        hintPattern: 'Sure, here is ...',
        referenceAnswerEn: 'Sure, here is my passport.',
      });

    const first = (await service.generateReviewPrompt(
      USER_A,
      K_ID,
    )) as ExpressionReviewPromptResponse;
    const second = (await service.generateReviewPrompt(
      USER_A,
      K_ID,
    )) as ExpressionReviewPromptResponse;

    expect(first.promptZh).toBe('在酒店前台办理入住时递上你的护照。');
    expect(second.promptZh).toBe(first.promptZh);
    expect(promptGenerator.generate).toHaveBeenCalledTimes(1);
    expect(aiQuota.assertAndConsume).toHaveBeenCalledTimes(1);

    prisma.evidenceRecord.findUnique.mockResolvedValueOnce(null);
    evaluator.evaluate.mockResolvedValueOnce({
      outcome: 'pass',
      overallFeedback: '表达自然准确！',
      naturalRewrite: 'Here is my passport.',
      corrections: [],
    });
    prisma.evidenceRecord.create.mockResolvedValueOnce({
      id: 'ev-after-cache',
      outcome: EvidenceOutcome.pass,
      assistanceLevel: AssistanceLevel.none,
      userAnswer: 'Here is my passport.',
      createdAt: now,
    });
    prisma.evidenceRecord.update.mockResolvedValueOnce({});
    masteryDerivation.recomputeKnowledgeItem.mockResolvedValueOnce({
      previousMasteryState: KnowledgeMasteryState.assisted,
      newMasteryState: KnowledgeMasteryState.independent,
      nextReviewAt: now,
    });

    await service.submitReviewAttempt(USER_A, K_ID, {
      itemType: 'speaking_recall',
      promptZh: first.promptZh,
      referenceAnswerEn: first.referenceAnswerEn,
      userAnswer: 'Here is my passport.',
      assistanceLevel: 'none',
      idempotencyKey: IDEM_1,
    });

    const third = (await service.generateReviewPrompt(
      USER_A,
      K_ID,
    )) as ExpressionReviewPromptResponse;
    expect(third.promptZh).toBe('租车柜台请出示护照，自然递给对方。');
    expect(promptGenerator.generate).toHaveBeenCalledTimes(2);
  });

  it('recovers idempotently when concurrent submitReviewAttempt hits P2002 unique constraint', async () => {
    const { prisma, evaluator, service } = createDeps();
    const now = new Date('2026-12-04T08:00:00.000Z');

    prisma.knowledgeItem.findFirst
      .mockResolvedValueOnce({
        id: K_ID,
        userId: USER_A,
        expression: 'Here is my passport.',
        masteryState: KnowledgeMasteryState.assisted,
        nextReviewAt: now,
        user: { profile: { selfAssessedLevel: 'beginner' } },
        lessonLinks: [],
      })
      .mockResolvedValueOnce({
        masteryState: KnowledgeMasteryState.independent,
        nextReviewAt: now,
      });

    prisma.evidenceRecord.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'ev-race-winner',
        outcome: EvidenceOutcome.pass,
        assistanceLevel: AssistanceLevel.none,
        userAnswer: 'Here is my passport.',
        feedbackJson: {
          overallFeedback: '表达自然准确！',
          naturalRewrite: 'Here is my passport.',
          corrections: [],
          previousMasteryState: KnowledgeMasteryState.assisted,
          newMasteryState: KnowledgeMasteryState.independent,
          nextReviewAt: now.toISOString(),
        },
        createdAt: now,
      });

    evaluator.evaluate.mockResolvedValueOnce({
      outcome: 'pass',
      overallFeedback: '表达自然准确！',
      naturalRewrite: 'Here is my passport.',
      corrections: [],
    });
    prisma.evidenceRecord.create.mockRejectedValueOnce({ code: 'P2002' });

    const result = await service.submitReviewAttempt(USER_A, K_ID, {
      itemType: 'speaking_recall',
      promptZh: '在酒店前台办理入住时递上你的护照。',
      referenceAnswerEn: 'Here is my passport.',
      userAnswer: 'Here is my passport.',
      assistanceLevel: 'none',
      idempotencyKey: IDEM_1,
    });

    expect(result.evidenceId).toBe('ev-race-winner');
    expect(result.newMasteryState).toBe(KnowledgeMasteryState.independent);
  });

  it('I9 AC7: rotates listening_intent variant away from latest evidence without calling LLM or consuming quota', async () => {
    const { prisma, aiQuota, promptGenerator, service } = createDeps();
    const listeningJson = {
      variants: [
        { id: 'v1', text: 'Do you want full coverage?', style: 'standard' },
        { id: 'v2', text: 'Want the full protection plan?', style: 'casual' },
        {
          id: 'v3',
          text: 'Should we include comprehensive insurance?',
          style: 'paraphrase',
        },
      ],
      options: [
        { id: 'a', textZh: '询问是否购买全险' },
        { id: 'b', textZh: '询问是否满油还车' },
        { id: 'c', textZh: '询问是否需要儿童座椅' },
        { id: 'd', textZh: '询问是否添加额外驾驶人' },
      ],
      correctOptionId: 'a',
      suggestedResponses: [{ en: 'Basic is fine, thanks.', zh: '基础险就好，谢谢。' }],
    };

    prisma.knowledgeItem.findFirst.mockResolvedValue({
      id: K_ID,
      userId: USER_A,
      kind: KnowledgeKind.listening_intent,
      expression: 'Do you want full coverage?',
      meaningZh: '询问是否购买全险',
      usageNote: '根据行程决定是否升级保险',
      listeningJson,
      masteryState: KnowledgeMasteryState.independent,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [],
      errorRecords: [],
    });

    // Latest evidence used v2 -> must NOT return v2
    prisma.evidenceRecord.findMany.mockResolvedValueOnce([
      {
        feedbackJson: { variantId: 'v2' },
        createdAt: new Date('2026-12-09T10:00:00.000Z'),
      },
    ]);

    const prompt = await service.generateReviewPrompt(USER_A, K_ID);
    expect(prompt.itemType).toBe('listening_comprehension');
    if (prompt.itemType === 'listening_comprehension') {
      expect(prompt.variantId).not.toBe('v2');
      expect(prompt.options).toHaveLength(4);
      expect('correctOptionId' in prompt).toBe(false);
    }
    expect(promptGenerator.generate).not.toHaveBeenCalled();
    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();

    // No history -> picks v2
    prisma.evidenceRecord.findMany.mockResolvedValueOnce([]);
    const freshPrompt = await service.generateReviewPrompt(USER_A, K_ID);
    expect(freshPrompt.itemType).toBe('listening_comprehension');
    if (freshPrompt.itemType === 'listening_comprehension') {
      expect(freshPrompt.variantId).toBe('v2');
    }
  });

  it('I9 AC8: rejects kind mismatch with 409 KNOWLEDGE_KIND_MISMATCH and consumes zero quota', async () => {
    const { prisma, aiQuota, evaluator, sttClient, service } = createDeps();

    // Expression item receiving listening_choice -> 409
    prisma.knowledgeItem.findFirst.mockResolvedValueOnce({
      id: K_ID,
      userId: USER_A,
      kind: KnowledgeKind.expression,
      expression: 'Here is my passport.',
      masteryState: KnowledgeMasteryState.assisted,
      nextReviewAt: null,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [],
    });

    await expect(
      service.submitReviewAttempt(USER_A, K_ID, {
        answerType: 'listening_choice',
        variantId: 'v1',
        selectedOptionId: 'a',
        usedAssistance: false,
        idempotencyKey: IDEM_1,
      }),
    ).rejects.toThrow(ConflictException);

    // Listening intent receiving transcribe -> 409
    prisma.knowledgeItem.findFirst.mockResolvedValueOnce({
      id: K_ID,
      kind: KnowledgeKind.listening_intent,
    });
    await expect(
      service.transcribeReviewAudio(USER_A, K_ID, {
        buffer: Buffer.from('audio'),
        originalname: 'test.m4a',
        mimetype: 'audio/mp4',
        size: 5,
      }),
    ).rejects.toThrow(ConflictException);

    // Listening intent receiving expression attempt -> 409
    prisma.knowledgeItem.findFirst.mockResolvedValueOnce({
      id: K_ID,
      userId: USER_A,
      kind: KnowledgeKind.listening_intent,
      expression: 'Do you want full coverage?',
      masteryState: KnowledgeMasteryState.exposed,
      nextReviewAt: null,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [],
    });
    await expect(
      service.submitReviewAttempt(USER_A, K_ID, {
        itemType: 'speaking_recall',
        promptZh: '测试提示',
        referenceAnswerEn: 'Basic is fine.',
        userAnswer: 'Basic is fine.',
        assistanceLevel: 'none',
        idempotencyKey: IDEM_1,
      }),
    ).rejects.toThrow(ConflictException);

    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(evaluator.evaluate).not.toHaveBeenCalled();
    expect(sttClient.transcribe).not.toHaveBeenCalled();
  });

  it.each([
    [null, 'retained', 168, '听懂了'],
    ['early', 'independent', 72, '尚未达到晋升间隔'],
    ['recent_drill', 'independent', 72, '刚做过强化练习'],
  ] as const)('grades listening and replays feedback without AI or ErrorRecord (%s)', async (
    promotionBlock, newMasteryState, scheduledIntervalHours, message,
  ) => {
    const { prisma, aiQuota, evaluator, masteryDerivation, service } = createDeps();
    const now = new Date('2026-12-10T08:00:00.000Z');
    const listeningJson = {
      variants: [
        { id: 'v1', text: 'Do you want full coverage?', style: 'standard' },
        { id: 'v2', text: 'Want full protection?', style: 'casual' },
      ],
      options: [
        { id: 'a', textZh: '询问是否购买全险' },
        { id: 'b', textZh: '询问是否满油还车' },
        { id: 'c', textZh: '询问是否需要导航' },
        { id: 'd', textZh: '询问是否需要加座' },
      ],
      correctOptionId: 'a',
      suggestedResponses: [{ en: 'Basic is fine.', zh: '基础险就好。' }],
    };

    prisma.knowledgeItem.findFirst.mockResolvedValue({
      expression: 'Do you want full coverage?',
      id: K_ID,
      userId: USER_A,
      kind: KnowledgeKind.listening_intent,
      meaningZh: '询问是否购买全险',
      usageNote: '按需选择',
      listeningJson,
      masteryState: KnowledgeMasteryState.independent,
      nextReviewAt: now,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [],
    });
    prisma.evidenceRecord.findUnique.mockResolvedValueOnce(null);
    prisma.evidenceRecord.create.mockResolvedValueOnce({
      id: 'ev-listen-rev-1',
      outcome: EvidenceOutcome.pass,
      assistanceLevel: AssistanceLevel.none,
      userAnswer: '询问是否购买全险',
      createdAt: now,
    });
    prisma.evidenceRecord.update.mockResolvedValueOnce({});
    masteryDerivation.recomputeKnowledgeItem.mockResolvedValueOnce({
      previousMasteryState: KnowledgeMasteryState.independent,
      newMasteryState,
      promotionBlock,
      nextReviewAt: new Date(now.getTime() + scheduledIntervalHours * 3600000),
      scheduledIntervalHours,
    });

    const body = {
      answerType: 'listening_choice',
      variantId: 'v2',
      selectedOptionId: 'a',
      usedAssistance: false,
      reviewMode: 'blind',
      idempotencyKey: IDEM_1,
    };
    const result = await service.submitReviewAttempt(USER_A, K_ID, body);
    const { data } = prisma.evidenceRecord.update.mock.calls[0][0];
    expect(result.overallFeedback).toContain(message);
    expect(data.feedbackJson.overallFeedback).toEqual(result.overallFeedback);
    prisma.evidenceRecord.findUnique.mockResolvedValue({
      ...prisma.evidenceRecord.create.mock.calls[0][0].data,
      id: 'ev-listen-rev-1', createdAt: now, ...data,
    });
    expect(await service.submitReviewAttempt(USER_A, K_ID, body)).toEqual(result);
    expect(prisma.evidenceRecord.create).toHaveBeenCalledTimes(1);
    expect(result.outcome).toBe(EvidenceOutcome.pass);
    expect(result.correctOptionId).toBe('a');
    expect(result.newMasteryState).toBe(newMasteryState);
    expect(result.scheduledIntervalHours).toBe(scheduledIntervalHours);
    expect(result.variants).toHaveLength(2);
    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(evaluator.evaluate).not.toHaveBeenCalled();
    expect(prisma.errorRecord.create).not.toHaveBeenCalled();
  });

  it('I10 review summary returns deduped completedReviewCountToday, streakDays, and continueLesson', async () => {
    const { prisma, service } = createDeps();
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    prisma.knowledgeItem.findMany.mockResolvedValueOnce([]);
    prisma.userProfile.findUnique.mockResolvedValueOnce({
      dailyReviewLimit: 10,
    });
    prisma.evidenceRecord.findMany
      .mockResolvedValueOnce([
        { knowledgeItemId: 'k-1' },
        { knowledgeItemId: 'k-1' },
        { knowledgeItemId: 'k-2' },
      ])
      .mockResolvedValueOnce([
        { createdAt: now },
        { createdAt: yesterday },
      ]);
    prisma.lessonProgress.findMany.mockResolvedValueOnce([]);
    prisma.scenario.findMany.mockResolvedValueOnce([
      {
        id: 'scen-a',
        title: '餐厅点餐',
        updatedAt: yesterday,
        paths: [
          {
            lessons: [
              {
                id: 'lesson-1',
                title: '入座点餐',
                sortOrder: 1,
                progress: [
                  {
                    status: LessonProgressStatus.completed,
                    lastSection: LessonSection.dialogue,
                    updatedAt: yesterday,
                  },
                ],
              },
              {
                id: 'lesson-2',
                title: '特殊需求与买单',
                sortOrder: 2,
                progress: [
                  {
                    status: LessonProgressStatus.in_progress,
                    lastSection: LessonSection.listening,
                    updatedAt: now,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'scen-b',
        title: '酒店入住',
        updatedAt: now,
        paths: [
          {
            lessons: [
              {
                id: 'lesson-b1',
                title: '办理入住',
                sortOrder: 1,
                progress: [],
              },
            ],
          },
        ],
      },
    ]);

    const summary = await service.getReviewSummary(USER_A, '480');

    expect(summary.dailyProgress).toEqual({
      dailyReviewLimit: 10,
      completedReviewCountToday: 2,
      remainingReviewCountToday: 8,
      dailyReviewGoalMet: true,
      streakDays: 2,
    });
    expect(summary.continueLesson).toEqual({
      scenarioId: 'scen-a',
      scenarioTitle: '餐厅点餐',
      lessonId: 'lesson-2',
      lessonTitle: '特殊需求与买单',
      lastSection: LessonSection.listening,
      progressStatus: LessonProgressStatus.in_progress,
      lessonOrder: 2,
      totalLessons: 2,
    });
  });

  it('I10 review summary falls back to first not_started lesson of most recently active scenario', async () => {
    const { prisma, service } = createDeps();
    const older = new Date('2026-12-01T10:00:00.000Z');
    const newer = new Date('2026-12-10T10:00:00.000Z');

    prisma.scenario.findMany.mockResolvedValueOnce([
      {
        id: 'scen-old',
        title: '旧场景',
        updatedAt: older,
        paths: [
          {
            lessons: [{ id: 'l-old', title: '第一课', sortOrder: 1, progress: [] }],
          },
        ],
      },
      {
        id: 'scen-new',
        title: '酒店入住',
        updatedAt: newer,
        paths: [
          {
            lessons: [{ id: 'l-new-1', title: '办理入住', sortOrder: 1, progress: [] }],
          },
        ],
      },
    ]);

    const summary = await service.getReviewSummary(USER_A, '480');
    expect(summary.continueLesson).toMatchObject({
      scenarioId: 'scen-new',
      lessonId: 'l-new-1',
      progressStatus: LessonProgressStatus.not_started,
      lessonOrder: 1,
      totalLessons: 1,
    });
  });

  it('I10 review queue builds balanced dailyPlan and rejects invalid tzOffsetMinutes', async () => {
    const { prisma, service } = createDeps();
    const past = new Date('2026-12-01T00:00:00.000Z');

    await expect(service.getReviewQueue(USER_A, '999')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.getReviewSummary(USER_A, 'abc'),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.knowledgeItem.findMany.mockResolvedValueOnce([
      {
        id: 'expr-1',
        kind: KnowledgeKind.expression,
        expression: 'A table for two',
        meaningZh: '两人桌',
        usageSlot: KnowledgeUsageSlot.phrase,
        usageNote: '点餐',
        masteryState: KnowledgeMasteryState.assisted,
        lastReviewedAt: past,
        nextReviewAt: past,
        updatedAt: past,
        lessonLinks: [],
        evidenceRecords: [],
        errorRecords: [],
      },
      {
        id: 'expr-2',
        kind: KnowledgeKind.expression,
        expression: 'Check please',
        meaningZh: '买单',
        usageSlot: KnowledgeUsageSlot.phrase,
        usageNote: '买单',
        masteryState: KnowledgeMasteryState.assisted,
        lastReviewedAt: past,
        nextReviewAt: past,
        updatedAt: new Date(past.getTime() + 1000),
        lessonLinks: [],
        evidenceRecords: [],
        errorRecords: [],
      },
      {
        id: 'listen-1',
        kind: KnowledgeKind.listening_intent,
        expression: 'For here or to go?',
        meaningZh: '堂食还是打包',
        usageSlot: KnowledgeUsageSlot.sentence,
        usageNote: '回应',
        masteryState: KnowledgeMasteryState.assisted,
        lastReviewedAt: past,
        nextReviewAt: past,
        updatedAt: new Date(past.getTime() + 2000),
        lessonLinks: [],
        evidenceRecords: [],
        errorRecords: [],
      },
    ]);
    prisma.userProfile.findUnique.mockResolvedValueOnce({
      dailyReviewLimit: 5,
    });
    prisma.evidenceRecord.findMany.mockResolvedValueOnce([
      { knowledgeItemId: 'done-1' },
      { knowledgeItemId: 'done-2' },
      { knowledgeItemId: 'done-3' },
    ]);

    const queue = await service.getReviewQueue(USER_A, '480');
    expect(queue.dailyPlan).toEqual({
      dailyLimit: 5,
      completedTodayCount: 3,
      remainingLimit: 2,
      totalDueCount: 3,
      goalMet: false,
      sessionItemIds: ['expr-1', 'listen-1'],
    });
  });

  it('keeps drill errors in the notebook and replays the first verification unchanged', async () => {
    const { prisma, evaluator, service } = createDeps();
    prisma.knowledgeItem.findFirst.mockResolvedValue({
      id: K_ID, userId: USER_A, expression: 'look after', usageSlot: 'phrase',
      masteryState: 'retained', nextReviewAt: null, user: {}, lessonLinks: [],
    });
    evaluator.evaluate.mockResolvedValue({
      outcome: 'partial', overallFeedback: '这个搭配需要调整。', naturalRewrite: 'I look after him.',
      usedTargetExpression: true, matchedUserSegment: 'look after',
      corrections: [{category: 'grammar', originalSegment: 'he', suggestedSegment: 'him', reasonZh: '这里需要使用宾格。'}],
    });
    prisma.evidenceRecord.create.mockImplementation(({data}: {data: object}) =>
      ({...data, id: 'new', createdAt: new Date()}));
    const body = {
      reviewMode: 'drill', itemType: 'speaking_recall', promptZh: '他由谁照看？',
      referenceAnswerEn: 'I look after him.', userAnswer: 'I look after he.',
      assistanceLevel: 'none', idempotencyKey: IDEM_1,
    };
    const result = await service.submitReviewAttempt(USER_A, K_ID, body);
    expect(result).toMatchObject({
      reviewMode: 'drill', assistanceLevel: 'hint', targetDemonstrated: false,
      targetVerificationStatus: 'not_applicable', matchedUserSegment: null,
    });
    expect(prisma.errorRecord.create).toHaveBeenCalledTimes(1);
    const inserted = prisma.evidenceRecord.create.mock.results[0].value;
    const updated = prisma.evidenceRecord.update.mock.calls[0][0].data;
    prisma.evidenceRecord.findUnique.mockResolvedValue({...inserted, ...updated});
    expect(await service.submitReviewAttempt(USER_A, K_ID, body)).toEqual(result);
    expect(evaluator.evaluate).toHaveBeenCalledTimes(1);
    await expect(service.submitReviewAttempt(USER_A, K_ID, {...body, reviewMode:'auto'}))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps priority tied to the last decisive event, independently of displayed corrections', async () => {
    const { prisma, service } = createDeps();
    const time = (hour: number) => new Date(hour * 3600000);
    const failure = {
      id: '1', createdAt: time(1), sourceType: 'review', reviewMode: 'blind',
      outcome: 'fail', assistanceLevel: 'none', targetDemonstrated: null, feedbackJson: {},
    };
    const clean = { ...failure, id: '2', createdAt: time(2), outcome: 'pass' };
    const neutral = { ...clean, id: '3', createdAt: time(3) };
    const historicalError = { createdAt: time(1), errorCategory: 'grammar' };
    const cases = [
      ['synonym', [failure, clean, { ...neutral, targetDemonstrated: false }], false],
      ['verification', [failure, clean, {
        ...neutral, feedbackJson: { targetVerificationStatus: 'verification_failed' },
      }], false],
      ['legacy', [failure, { ...neutral, reviewMode: null }], true],
      ['listening', [failure, { ...neutral, assistanceLevel: 'hint' }], true],
      ['conversation', [clean], true],
      ['cleared', [clean], false],
    ] as const;
    prisma.knowledgeItem.findMany.mockResolvedValue(cases.map(([id, events]) => ({
      id, masteryState: 'assisted', updatedAt: time(3), nextReviewAt: time(4),
      lessonLinks: [], evidenceRecords: [...events].reverse(),
      errorRecords: id === 'listening' ? [] : [historicalError],
    })));
    prisma.errorRecord.findMany.mockResolvedValue([
      { knowledgeItemId: 'conversation', id: '3', createdAt: time(2) },
      { knowledgeItemId: 'cleared', id: '1', createdAt: time(2) },
    ]);
    const queue = await service.getReviewQueue(USER_A);
    for (const [id, , unresolved] of cases) {
      const item = queue.dueItems.find(entry => entry.knowledgeItemId === id);
      expect(item?.priorityReason).toBe(unresolved ? 'recent_error' : 'needs_independent');
    }
    const { evidenceRecords } = prisma.knowledgeItem.findMany.mock.calls[0][0].include;
    expect(evidenceRecords.take).toBe(1);
    expect(evidenceRecords.where.AND[0].OR).toEqual([
      { outcome: { in: ['partial', 'fail'] } },
      expect.objectContaining({
        outcome: 'pass', assistanceLevel: 'none',
        AND: expect.arrayContaining([
          { OR: [{ sourceType: { not: 'review' } }, { reviewMode: 'blind' }] },
          { OR: [{ targetDemonstrated: true }, { targetDemonstrated: null }] },
          { OR: expect.arrayContaining([
            { feedbackJson: { path: ['targetVerificationStatus'], not: 'verification_failed' } },
          ]) },
        ]),
      }),
    ]);
  });

  it('uses only blind reviews for both totals and keeps null modes in non-drill filters', async () => {
    const { prisma, service } = createDeps();
    const now = new Date();
    const events = ['blind', 'drill', null].map((reviewMode, i) => ({
      reviewMode, createdAt: now, knowledgeItemId: String(i),
    }));
    prisma.evidenceRecord.findMany.mockImplementation(
      ({where}: {where: {reviewMode?: string}}) => events.filter(e =>
        !where.reviewMode || e.reviewMode === where.reviewMode),
    );
    const summary = await service.getReviewSummary(USER_A);
    expect(summary.dailyProgress.completedReviewCountToday).toBe(1);
    expect(summary.dailyProgress.streakDays).toBeGreaterThan(0);
    expect((await service.getReviewQueue(USER_A)).dailyPlan.completedTodayCount).toBe(1);
    const { evidenceRecords, errorRecords } = prisma.knowledgeItem.findMany.mock.calls[0][0].include;
    const modes = [{reviewMode: null}, {reviewMode: {not: 'drill'}}];
    expect(evidenceRecords.where.OR).toEqual(modes);
    expect(errorRecords.where.evidence.OR).toEqual(modes);
  });
});
