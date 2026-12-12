import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  AssistanceLevel,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
} from '@prisma/client';
import { KnowledgeService } from './knowledge.service';

const USER_A = '11111111-1111-4111-8111-111111111111';
const ITEM_1 = '22222222-2222-4222-8222-222222222222';
const LESSON_1 = '33333333-3333-4333-8333-333333333333';
const LESSON_2 = '44444444-4444-4444-8444-444444444444';
const SCENARIO_1 = '55555555-5555-4555-8555-555555555555';
const SCENARIO_2 = '66666666-6666-4666-8666-666666666666';

describe('KnowledgeService (I8)', () => {
  const createDeps = () => {
    const prisma = {
      knowledgeItem: {
        groupBy: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      errorRecord: {
        groupBy: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      scenario: {
        findMany: jest.fn(),
      },
    };
    const service = new KnowledgeService(prisma as any);
    return { prisma, service };
  };

  it('lists items with filters, pagination, and unfiltered user summary', async () => {
    const { prisma, service } = createDeps();
    prisma.knowledgeItem.groupBy.mockResolvedValueOnce([
      { masteryState: KnowledgeMasteryState.exposed, _count: { _all: 5 } },
      { masteryState: KnowledgeMasteryState.assisted, _count: { _all: 3 } },
      { masteryState: KnowledgeMasteryState.independent, _count: { _all: 2 } },
      { masteryState: KnowledgeMasteryState.retained, _count: { _all: 1 } },
    ]);
    prisma.errorRecord.count.mockResolvedValueOnce(4);
    prisma.scenario.findMany.mockResolvedValueOnce([
      {
        id: SCENARIO_2,
        title: '旧旅行场景',
        archivedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
      {
        id: SCENARIO_1,
        title: '入境审查',
        archivedAt: null,
      },
    ]);
    prisma.knowledgeItem.count.mockResolvedValueOnce(3);
    prisma.knowledgeItem.findMany.mockResolvedValueOnce([
      {
        id: ITEM_1,
        expression: 'How long will you stay?',
        meaningZh: '您会待多久？',
        usageSlot: KnowledgeUsageSlot.sentence,
        usageNote: '入境或前台询问停留时长',
        exampleEn: 'How long will you stay in Tokyo?',
        exampleZh: '您会在东京待多久？',
        masteryState: KnowledgeMasteryState.assisted,
        lastReviewedAt: new Date('2026-12-09T06:00:00.000Z'),
        nextReviewAt: new Date('2026-12-09T06:00:00.000Z'),
        lessonLinks: [
          {
            lesson: {
              title: '回答基本问题',
              path: { scenario: { title: '入境审查' } },
            },
          },
        ],
        _count: { evidenceRecords: 2, errorRecords: 1 },
      },
    ]);

    const res = await service.listItems(USER_A, {
      q: ' 入境 ',
      scenarioId: SCENARIO_1,
      masteryState: 'assisted',
      limit: '1',
      offset: '0',
    });

    expect(prisma.knowledgeItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: USER_A,
          masteryState: KnowledgeMasteryState.assisted,
          lessonLinks: {
            some: { lesson: { path: { scenarioId: SCENARIO_1 } } },
          },
          OR: expect.arrayContaining([
            { expression: { contains: '入境', mode: 'insensitive' } },
            { meaningZh: { contains: '入境', mode: 'insensitive' } },
            {
              lessonLinks: {
                some: {
                  lesson: {
                    OR: [
                      { title: { contains: '入境', mode: 'insensitive' } },
                      {
                        path: {
                          scenario: {
                            title: { contains: '入境', mode: 'insensitive' },
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          ]),
        }),
        take: 1,
        skip: 0,
      }),
    );
    expect(prisma.knowledgeItem.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: USER_A,
          lessonLinks: {
            some: { lesson: { path: { scenarioId: SCENARIO_1 } } },
          },
        },
      }),
    );
    expect(res.scenarios).toEqual([
      {
        scenarioId: SCENARIO_1,
        scenarioTitle: '入境审查',
        scenarioArchived: false,
      },
      {
        scenarioId: SCENARIO_2,
        scenarioTitle: '旧旅行场景',
        scenarioArchived: true,
      },
    ]);
    expect(res.summary).toEqual({
      totalCount: 11,
      unseenCount: 0,
      exposedCount: 5,
      assistedCount: 3,
      independentCount: 2,
      retainedCount: 1,
      totalErrorCount: 4,
    });
    expect(res.total).toBe(3);
    expect(res.hasMore).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      knowledgeItemId: ITEM_1,
      sourceScenarioTitle: '入境审查',
      sourceLessonTitle: '回答基本问题',
      evidenceCount: 2,
      errorCount: 1,
    });
  });

  it('rejects invalid listItems query parameters with 400 VALIDATION_ERROR', async () => {
    const { service } = createDeps();

    await expect(
      service.listItems(USER_A, { masteryState: 'invalid_state' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.listItems(USER_A, { limit: '0' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.listItems(USER_A, { limit: 'abc' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.listItems(USER_A, { offset: '-1' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.listItems(USER_A, { scenarioId: 'not-a-uuid' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.listErrors(USER_A, { scenarioId: 'not-a-uuid' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns 404 for invalid UUID or unowned knowledge item detail', async () => {
    const { prisma, service } = createDeps();

    await expect(
      service.getItemDetail(USER_A, 'not-a-uuid'),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.knowledgeItem.findFirst).not.toHaveBeenCalled();

    prisma.knowledgeItem.findFirst.mockResolvedValueOnce(null);
    await expect(service.getItemDetail(USER_A, ITEM_1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns deduplicated cross-scenario sources (including archived), safe feedback summary, and errors', async () => {
    const { prisma, service } = createDeps();
    prisma.knowledgeItem.findFirst.mockResolvedValueOnce({
      id: ITEM_1,
      expression: 'Could I have the bill, please?',
      meaningZh: '请问可以结账吗？',
      usageSlot: KnowledgeUsageSlot.sentence,
      usageNote: '餐厅礼貌结账',
      exampleEn: 'Excuse me, could I have the bill, please?',
      exampleZh: '打扰一下，请问可以结账吗？',
      masteryState: KnowledgeMasteryState.independent,
      lastReviewedAt: new Date('2026-12-09T08:00:00.000Z'),
      nextReviewAt: new Date('2026-12-12T08:00:00.000Z'),
      lessonLinks: [
        {
          lesson: {
            id: LESSON_1,
            title: '买单与支付',
            path: {
              scenario: {
                id: SCENARIO_1,
                title: '餐厅点餐',
                archivedAt: null,
              },
            },
          },
        },
        {
          lesson: {
            id: LESSON_1,
            title: '买单与支付',
            path: {
              scenario: {
                id: SCENARIO_1,
                title: '餐厅点餐',
                archivedAt: null,
              },
            },
          },
        },
        {
          lesson: {
            id: LESSON_2,
            title: '酒吧结账',
            path: {
              scenario: {
                id: SCENARIO_2,
                title: '旧旅行场景',
                archivedAt: new Date('2026-12-01T00:00:00.000Z'),
              },
            },
          },
        },
      ],
      evidenceRecords: [
        {
          id: 'ev-1',
          sourceType: EvidenceSourceType.review,
          assistanceLevel: AssistanceLevel.none,
          outcome: EvidenceOutcome.pass,
          userAnswer: 'Could I have the bill, please?',
          feedbackJson: {
            overallFeedback: '表达非常自然。',
            naturalRewrite: 'Could I have the bill, please?',
          },
          lesson: { title: '买单与支付' },
          createdAt: new Date('2026-12-09T08:00:00.000Z'),
        },
        {
          id: 'ev-2',
          sourceType: EvidenceSourceType.conversation,
          assistanceLevel: AssistanceLevel.hint,
          outcome: EvidenceOutcome.partial,
          userAnswer: 'Give me bill',
          feedbackJson: 'legacy-non-object',
          lesson: null,
          createdAt: new Date('2026-12-08T08:00:00.000Z'),
        },
      ],
      errorRecords: [
        {
          id: 'err-1',
          errorCategory: ErrorCategory.tone,
          wrongText: 'Give me bill',
          correctedText: 'Could I have the bill, please?',
          reasonZh: '直接用 Give me 显得生硬。',
          evidence: { sourceType: EvidenceSourceType.conversation },
          lesson: { title: '买单与支付' },
          createdAt: new Date('2026-12-08T08:00:00.000Z'),
        },
      ],
    });

    const detail = await service.getItemDetail(USER_A, ITEM_1);

    expect(detail.sources).toEqual([
      {
        lessonId: LESSON_1,
        lessonTitle: '买单与支付',
        scenarioId: SCENARIO_1,
        scenarioTitle: '餐厅点餐',
        scenarioArchived: false,
      },
      {
        lessonId: LESSON_2,
        lessonTitle: '酒吧结账',
        scenarioId: SCENARIO_2,
        scenarioTitle: '旧旅行场景',
        scenarioArchived: true,
      },
    ]);
    expect(detail.evidences[0]).toMatchObject({
      evidenceId: 'ev-1',
      overallFeedback: '表达非常自然。',
      naturalRewrite: 'Could I have the bill, please?',
    });
    expect(detail.evidences[1]).toMatchObject({
      evidenceId: 'ev-2',
      overallFeedback: null,
      naturalRewrite: null,
    });
    expect(detail.errors).toHaveLength(1);
    expect(detail.errors[0]?.sourceType).toBe(EvidenceSourceType.conversation);
  });

  it('lists errors with category filter, unlinked conversation errors, and full categoryCounts', async () => {
    const { prisma, service } = createDeps();
    prisma.errorRecord.groupBy.mockResolvedValueOnce([
      { errorCategory: ErrorCategory.grammar, _count: { _all: 3 } },
      { errorCategory: ErrorCategory.chinglish, _count: { _all: 2 } },
    ]);
    prisma.scenario.findMany.mockResolvedValueOnce([
      { id: SCENARIO_1, title: '入境审查', archivedAt: null },
    ]);
    prisma.errorRecord.count.mockResolvedValueOnce(2);
    prisma.errorRecord.findMany.mockResolvedValueOnce([
      {
        id: 'err-linked',
        errorCategory: ErrorCategory.grammar,
        wrongText: 'I stay here about a week',
        correctedText: 'I will stay here for about a week',
        reasonZh: '持续时长前需加 for。',
        evidence: { sourceType: EvidenceSourceType.review },
        lesson: {
          title: '回答基本问题',
          path: { scenario: { title: '入境审查' } },
        },
        knowledgeItem: {
          id: ITEM_1,
          expression: 'How long will you stay?',
          masteryState: KnowledgeMasteryState.assisted,
        },
        createdAt: new Date('2026-12-09T06:00:00.000Z'),
      },
      {
        id: 'err-unlinked',
        errorCategory: ErrorCategory.grammar,
        wrongText: 'I am come from China',
        correctedText: 'I am from China',
        reasonZh: 'be 动词后不能直接接动词原形 come。',
        evidence: { sourceType: EvidenceSourceType.conversation },
        lesson: null,
        knowledgeItem: null,
        createdAt: new Date('2026-12-08T06:00:00.000Z'),
      },
    ]);

    const res = await service.listErrors(USER_A, {
      scenarioId: SCENARIO_1,
      category: 'grammar',
      q: '入境',
    });

    expect(prisma.errorRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: USER_A,
          errorCategory: ErrorCategory.grammar,
          AND: expect.arrayContaining([
            expect.objectContaining({ OR: expect.any(Array) }),
            expect.objectContaining({
              OR: expect.arrayContaining([
                { wrongText: { contains: '入境', mode: 'insensitive' } },
              ]),
            }),
          ]),
        }),
      }),
    );
    expect(res.scenarios).toEqual([
      {
        scenarioId: SCENARIO_1,
        scenarioTitle: '入境审查',
        scenarioArchived: false,
      },
    ]);

    expect(res.categoryCounts).toEqual({
      total: 5,
      grammar: 3,
      word_choice: 0,
      chinglish: 2,
      missing_info: 0,
      tone: 0,
    });
    expect(res.total).toBe(2);
    expect(res.hasMore).toBe(false);
    expect(res.items[0]?.knowledgeItemId).toBe(ITEM_1);
    expect(res.items[1]).toMatchObject({
      errorId: 'err-unlinked',
      knowledgeItemId: null,
      knowledgeExpression: null,
      knowledgeMasteryState: null,
      sourceLessonTitle: null,
    });
  });

  it('I9: filters items by kind and returns variants/suggestedResponses without options on listening_intent detail', async () => {
    const { prisma, service } = createDeps();
    prisma.knowledgeItem.groupBy.mockResolvedValueOnce([
      { masteryState: KnowledgeMasteryState.independent, _count: { _all: 2 } },
    ]);
    prisma.errorRecord.count.mockResolvedValueOnce(0);
    prisma.scenario.findMany.mockResolvedValueOnce([]);
    prisma.knowledgeItem.count.mockResolvedValueOnce(1);
    prisma.knowledgeItem.findMany.mockResolvedValueOnce([
      {
        id: ITEM_1,
        kind: KnowledgeKind.listening_intent,
        expression: 'Do you want full coverage?',
        meaningZh: '询问是否购买全险',
        usageSlot: KnowledgeUsageSlot.sentence,
        usageNote: '按需选择基础险或全险',
        exampleEn: 'Basic coverage is fine, thanks.',
        exampleZh: '基础险就好，谢谢。',
        masteryState: KnowledgeMasteryState.independent,
        lastReviewedAt: null,
        nextReviewAt: null,
        lessonLinks: [],
        _count: { evidenceRecords: 1, errorRecords: 0 },
      },
    ]);

    const listRes = await service.listItems(USER_A, {
      kind: 'listening_intent',
    });
    expect(prisma.knowledgeItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: USER_A,
          kind: KnowledgeKind.listening_intent,
        }),
      }),
    );
    expect(listRes.items[0]?.kind).toBe(KnowledgeKind.listening_intent);

    prisma.knowledgeItem.findFirst.mockResolvedValueOnce({
      id: ITEM_1,
      kind: KnowledgeKind.listening_intent,
      expression: 'Do you want full coverage?',
      meaningZh: '询问是否购买全险',
      usageSlot: KnowledgeUsageSlot.sentence,
      usageNote: '按需选择基础险或全险',
      exampleEn: 'Basic coverage is fine, thanks.',
      exampleZh: '基础险就好，谢谢。',
      listeningJson: {
        variants: [
          { id: 'v1', text: 'Do you want full coverage?', style: 'standard' },
          { id: 'v2', text: 'Want full protection?', style: 'casual' },
        ],
        options: [
          { id: 'a', textZh: '询问是否购买全险' },
          { id: 'b', textZh: '询问是否满油还车' },
          { id: 'c', textZh: '询问是否需要儿童座椅' },
          { id: 'd', textZh: '询问是否添加额外驾驶人' },
        ],
        correctOptionId: 'a',
        suggestedResponses: [
          { en: 'Basic coverage is fine, thanks.', zh: '基础险就好，谢谢。' },
        ],
      },
      masteryState: KnowledgeMasteryState.independent,
      lastReviewedAt: null,
      nextReviewAt: null,
      lessonLinks: [],
      evidenceRecords: [
        '刚做过强化练习，本次计为巩固。',
        '听懂了！原文：「Want full protection?」',
      ].map((overallFeedback, i) => ({
        id: String(i), createdAt: new Date(), sourceType: 'review',
        feedbackJson: { overallFeedback, variantText: 'Want full protection?' },
      })),
      errorRecords: [],
    });

    const detail = await service.getItemDetail(USER_A, ITEM_1);
    expect(detail.evidences.map(e => e.overallFeedback)).toEqual([
      '刚做过强化练习，本次计为巩固。\n原文：「Want full protection?」',
      '听懂了！原文：「Want full protection?」',
    ]);
    expect(detail.kind).toBe(KnowledgeKind.listening_intent);
    expect(detail.variants).toHaveLength(2);
    expect(detail.suggestedResponses).toHaveLength(1);
    expect('options' in detail).toBe(false);
    expect('correctOptionId' in detail).toBe(false);
  });
});
