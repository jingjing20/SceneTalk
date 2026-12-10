import { NotFoundException } from '@nestjs/common';
import {
  AssistanceLevel,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
} from '@prisma/client';
import { SpeechTranscriptionService } from '../../ai/speech-transcription.service';
import { ReviewService } from './review.service';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const K_ID = '33333333-3333-4333-8333-333333333333';
const IDEM_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('ReviewService (I5)', () => {
  const createDeps = () => {
    const prisma: any = {
      knowledgeItem: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      evidenceRecord: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      errorRecord: {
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
      expression: "I'm staying here for a week.",
      masteryState: KnowledgeMasteryState.assisted,
      nextReviewAt: now,
      user: { profile: { selfAssessedLevel: 'beginner' } },
      lessonLinks: [{ lesson: { id: 'lesson-1', title: '入境审查', communicationTask: { id: 'task-1', goalDescription: '说明停留天数' } } }],
    });
    prisma.evidenceRecord.findUnique.mockResolvedValue(null);
    evaluator.evaluate.mockResolvedValue({
      outcome: 'pass',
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

    const first = await service.generateReviewPrompt(USER_A, K_ID);
    const second = await service.generateReviewPrompt(USER_A, K_ID);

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

    const third = await service.generateReviewPrompt(USER_A, K_ID);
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
});
