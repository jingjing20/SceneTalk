import {
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeMasteryState,
  LessonExpressionRole,
  LessonMaterialStatus,
  PracticeItemType,
  PracticeSetStatus,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { LlmClient } from '../../ai/llm-client.interface';
import { PracticeEvaluatorService } from '../../ai/practice-evaluator.service';
import { PracticeSetGeneratorService } from '../../ai/practice-set-generator.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import { PracticeSetExecutorService } from './practice-set.executor';
import { PracticeSetJobPayload } from './practice-set.queue';
import { PracticeService } from './practice.service';

interface StoredPracticeSet {
  id: string;
  lessonId: string;
  userId: string;
  version: number;
  idempotencyKey: string;
  status: PracticeSetStatus;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredPracticeItem {
  id: string;
  practiceSetId: string;
  knowledgeItemId: string | null;
  itemType: PracticeItemType;
  sortOrder: number;
  promptZh: string;
  partnerLineEn: string | null;
  hintKeywordsJson: unknown;
  hintPattern: string;
  referenceAnswerEn: string;
}

interface StoredEvidence {
  id: string;
  userId: string;
  lessonId: string | null;
  communicationTaskId: string | null;
  knowledgeItemId: string | null;
  practiceItemId: string | null;
  idempotencyKey: string;
  sourceType: EvidenceSourceType;
  assistanceLevel: AssistanceLevel;
  userAnswer: string;
  outcome: EvidenceOutcome;
  feedbackJson: unknown;
  createdAt: Date;
}

interface StoredError {
  id: string;
  userId: string;
  evidenceId: string;
  lessonId: string | null;
  knowledgeItemId: string | null;
  errorCategory: ErrorCategory;
  wrongText: string;
  correctedText: string;
  reasonZh: string;
  createdAt: Date;
}

interface StoredKnowledge {
  id: string;
  userId: string;
  expression: string;
  meaningZh: string;
  masteryState: KnowledgeMasteryState;
}

function createInMemoryPracticePrisma(opts: {
  userId: string;
  lessonId: string;
  hasMaterial: boolean;
  knowledgeItemsSeed: StoredKnowledge[];
}) {
  const knowledgeItems = new Map<string, StoredKnowledge>(
    opts.knowledgeItemsSeed.map((k) => [k.id, k]),
  );
  const practiceSets = new Map<string, StoredPracticeSet>();
  const practiceItems = new Map<string, StoredPracticeItem>();
  const evidenceRecords = new Map<string, StoredEvidence>();
  const errorRecords = new Map<string, StoredError>();
  const taskId = randomUUID();

  const prisma = {
    knowledgeItems,
    practiceSets,
    practiceItems,
    evidenceRecords,
    errorRecords,
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(prisma),
    lesson: {
      findFirst: async ({
        where,
      }: {
        where: { id: string; archivedAt: null; path: { userId: string } };
      }) => {
        if (where.id !== opts.lessonId || where.path.userId !== opts.userId) {
          return null;
        }
        const sets = Array.from(practiceSets.values())
          .filter((s) => s.lessonId === opts.lessonId && s.userId === opts.userId)
          .sort((a, b) => b.version - a.version)
          .slice(0, 1)
          .map((set) => ({
            ...set,
            items: Array.from(practiceItems.values())
              .filter((i) => i.practiceSetId === set.id)
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((item) => ({
                ...item,
                evidenceRecords: Array.from(evidenceRecords.values())
                  .filter(
                    (ev) => ev.practiceItemId === item.id && ev.userId === opts.userId,
                  )
                  .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
                  .slice(0, 1),
              })),
          }));

        return {
          id: opts.lessonId,
          title: '入座与饮品沟通',
          communicationTask: {
            id: taskId,
            goalDescription: '向服务员说明人数并点水',
            successCriteria: '表达自然礼貌',
          },
          materials: opts.hasMaterial ? [{ id: randomUUID() }] : [],
          practiceSets: sets,
        };
      },
    },
    practiceSet: {
      create: async ({ data }: { data: Partial<StoredPracticeSet> }) => {
        const now = new Date();
        const record: StoredPracticeSet = {
          id: randomUUID(),
          lessonId: data.lessonId!,
          userId: data.userId!,
          version: data.version!,
          idempotencyKey: data.idempotencyKey!,
          status: data.status ?? PracticeSetStatus.pending,
          failureCode: null,
          failureMessage: null,
          createdAt: now,
          updatedAt: now,
        };
        practiceSets.set(record.id, record);
        return record;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredPracticeSet>;
      }) => {
        const existing = practiceSets.get(where.id)!;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        practiceSets.set(where.id, updated);
        return updated;
      },
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          userId_lessonId_idempotencyKey?: {
            userId: string;
            lessonId: string;
            idempotencyKey: string;
          };
        };
      }) => {
        if (where.id) {
          const found = practiceSets.get(where.id);
          if (!found) return null;
          return {
            ...found,
            lesson: {
              id: opts.lessonId,
              title: '入座与饮品沟通',
              summary: '说明人数并点水',
              communicationTask: {
                id: taskId,
                goalDescription: '向服务员说明人数并点水',
                successCriteria: '表达自然礼貌',
              },
              path: {
                scenario: { title: '餐厅点餐' },
              },
              materials: opts.hasMaterial
                ? [
                    {
                      status: LessonMaterialStatus.succeeded,
                      knowledgeLinks: Array.from(knowledgeItems.values()).map(
                        (item, idx) => ({
                          knowledgeItemId: item.id,
                          role:
                            idx % 2 === 0
                              ? LessonExpressionRole.speaking
                              : LessonExpressionRole.listening,
                          sortOrder: idx + 1,
                          knowledgeItem: item,
                        }),
                      ),
                    },
                  ]
                : [],
            },
            user: {
              id: found.userId,
              profile: { selfAssessedLevel: 'beginner' },
            },
          };
        }
        const key = where.userId_lessonId_idempotencyKey;
        if (key) {
          return (
            Array.from(practiceSets.values()).find(
              (s) =>
                s.userId === key.userId &&
                s.lessonId === key.lessonId &&
                s.idempotencyKey === key.idempotencyKey,
            ) ?? null
          );
        }
        return null;
      },
      findFirst: async ({
        where,
        orderBy,
      }: {
        where: Partial<StoredPracticeSet>;
        orderBy?: { version?: 'desc' };
      }) => {
        const matched = Array.from(practiceSets.values()).filter(
          (s) =>
            (where.lessonId === undefined || s.lessonId === where.lessonId) &&
            (where.userId === undefined || s.userId === where.userId) &&
            (where.status === undefined || s.status === where.status),
        );
        if (orderBy?.version === 'desc') {
          matched.sort((a, b) => b.version - a.version);
        }
        return matched[0] ?? null;
      },
    },
    practiceItem: {
      create: async ({ data }: { data: Omit<StoredPracticeItem, 'id'> }) => {
        const record: StoredPracticeItem = { id: randomUUID(), ...data };
        practiceItems.set(record.id, record);
        return record;
      },
      findFirst: async ({
        where,
      }: {
        where: { id: string; practiceSet: { userId: string } };
      }) => {
        const item = practiceItems.get(where.id);
        if (!item) return null;
        const set = practiceSets.get(item.practiceSetId);
        if (!set || set.userId !== where.practiceSet.userId) return null;
        return {
          ...item,
          practiceSet: {
            ...set,
            lesson: {
              id: set.lessonId,
              title: '入座与饮品沟通',
              communicationTask: {
                id: taskId,
                goalDescription: '向服务员说明人数并点水',
              },
            },
            user: {
              id: set.userId,
              profile: { selfAssessedLevel: 'beginner' },
            },
          },
        };
      },
    },
    evidenceRecord: {
      findUnique: async ({
        where,
      }: {
        where: {
          userId_practiceItemId_idempotencyKey: {
            userId: string;
            practiceItemId: string;
            idempotencyKey: string;
          };
        };
      }) => {
        const key = where.userId_practiceItemId_idempotencyKey;
        return (
          Array.from(evidenceRecords.values()).find(
            (e) =>
              e.userId === key.userId &&
              e.practiceItemId === key.practiceItemId &&
              e.idempotencyKey === key.idempotencyKey,
          ) ?? null
        );
      },
      create: async ({ data }: { data: Omit<StoredEvidence, 'id' | 'createdAt'> }) => {
        const record: StoredEvidence = {
          id: randomUUID(),
          ...data,
          createdAt: new Date(),
        };
        evidenceRecords.set(record.id, record);
        return record;
      },
      findMany: async ({
        where,
      }: {
        where: { userId: string; knowledgeItemId: string; sourceType: { in: EvidenceSourceType[] } };
      }) => {
        return Array.from(evidenceRecords.values())
          .filter(
            (e) =>
              e.userId === where.userId &&
              e.knowledgeItemId === where.knowledgeItemId &&
              where.sourceType.in.includes(e.sourceType),
          )
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      },
    },
    errorRecord: {
      create: async ({ data }: { data: Omit<StoredError, 'id' | 'createdAt'> }) => {
        const record: StoredError = {
          id: randomUUID(),
          ...data,
          createdAt: new Date(),
        };
        errorRecords.set(record.id, record);
        return record;
      },
      findMany: async () => [],
    },
    knowledgeItem: {
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
        const existing = knowledgeItems.get(where.id);
        if (!existing || existing.userId !== where.userId) return null;
        return {
          ...existing,
          _count: { lessonLinks: 1 },
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { masteryState: KnowledgeMasteryState };
      }) => {
        const existing = knowledgeItems.get(where.id);
        if (existing) {
          knowledgeItems.set(where.id, { ...existing, masteryState: data.masteryState });
        }
        return knowledgeItems.get(where.id);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          userId: string;
          id: string;
          masteryState: KnowledgeMasteryState;
        };
        data: { masteryState: KnowledgeMasteryState };
      }) => {
        const existing = knowledgeItems.get(where.id);
        if (
          existing &&
          existing.userId === where.userId &&
          existing.masteryState === where.masteryState
        ) {
          knowledgeItems.set(where.id, { ...existing, masteryState: data.masteryState });
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  };

  return prisma;
}

describe('Active Practice I3 Acceptance Criteria [auto]', () => {
  const userA = randomUUID();
  const userB = randomUUID();
  const lessonId = randomUUID();
  const k1 = randomUUID();
  const k2 = randomUUID();

  function buildValidPracticeSetJson() {
    return JSON.stringify({
      items: [
        {
          itemType: 'speaking_recall',
          targetKnowledgeItemId: k1,
          sortOrder: 1,
          promptZh: '走进餐厅时，告诉服务员需要两人桌。',
          partnerLineEn: null,
          hintKeywords: ['table', 'two'],
          hintPattern: 'A table for ___, please.',
          referenceAnswerEn: 'A table for two, please.',
        },
        {
          itemType: 'speaking_recall',
          targetKnowledgeItemId: k2,
          sortOrder: 2,
          promptZh: '礼貌请求多给几分钟看菜单。',
          partnerLineEn: null,
          hintKeywords: ['few more minutes', 'look at the menu'],
          hintPattern: 'Could we have ___ to ___?',
          referenceAnswerEn: 'Could we have a few more minutes to look at the menu?',
        },
        {
          itemType: 'listening_response',
          targetKnowledgeItemId: k1,
          sortOrder: 3,
          promptZh: '回应迎宾员关于人数的询问。',
          partnerLineEn: 'How many in your party?',
          hintKeywords: ['table', 'for two'],
          hintPattern: 'A table for ___, please.',
          referenceAnswerEn: 'A table for two, please.',
        },
        {
          itemType: 'listening_response',
          targetKnowledgeItemId: k2,
          sortOrder: 4,
          promptZh: '服务员问先点什么喝的，表示只要普通水并再看会儿菜单。',
          partnerLineEn: 'Can I start you off with something to drink?',
          hintKeywords: ['tap water', 'more minutes'],
          hintPattern: 'Just ___, please. Could we ___?',
          referenceAnswerEn: 'Just tap water, please. Could we have a few more minutes?',
        },
      ],
    });
  }

  function setupHarness(llmMock: jest.Mock, hasMaterial = true) {
    const prisma = createInMemoryPracticePrisma({
      userId: userA,
      lessonId,
      hasMaterial,
      knowledgeItemsSeed: [
        {
          id: k1,
          userId: userA,
          expression: 'A table for two, please.',
          meaningZh: '两人桌',
          masteryState: KnowledgeMasteryState.unseen,
        },
        {
          id: k2,
          userId: userA,
          expression: 'Could we have a few more minutes to look at the menu?',
          meaningZh: '再看几分钟菜单',
          masteryState: KnowledgeMasteryState.unseen,
        },
      ],
    });

    const aiQuota = {
      assertAndConsume: jest.fn().mockResolvedValue(undefined),
    } as unknown as AiQuotaService;

    const queue = {
      add: jest.fn().mockResolvedValue(undefined),
    } as unknown as Queue<PracticeSetJobPayload>;

    const llmClient: LlmClient = { completeJson: llmMock };
    const setGenerator = new PracticeSetGeneratorService(llmClient);
    const evaluator = new PracticeEvaluatorService(llmClient);
    const masteryDerivation = new MasteryDerivationService(
      prisma as unknown as PrismaService,
    );
    const service = new PracticeService(
      prisma as unknown as PrismaService,
      aiQuota,
      evaluator,
      masteryDerivation,
      queue,
    );
    const executor = new PracticeSetExecutorService(
      prisma as unknown as PrismaService,
      setGenerator,
    );

    return { prisma, aiQuota, queue, service, executor };
  }

  it('AC1: blocks practice generation with 409 when material is missing, and succeeds when ready', async () => {
    const noMaterial = setupHarness(jest.fn(), false);
    await expect(
      noMaterial.service.generatePracticeSet(userA, lessonId, {
        idempotencyKey: 'prac-key-0001',
      }),
    ).rejects.toThrow(ConflictException);

    const llmMock = jest.fn().mockResolvedValue({
      content: buildValidPracticeSetJson(),
      model: 'stub',
    });
    const { service, executor } = setupHarness(llmMock, true);

    const generated = await service.generatePracticeSet(userA, lessonId, {
      idempotencyKey: 'prac-key-0002',
    });
    expect(generated.status).toBe(PracticeSetStatus.pending);
    await executor.execute(generated.practiceSetId);

    const view = await service.getLessonPractice(userA, lessonId);
    expect(view.practiceSet?.status).toBe(PracticeSetStatus.succeeded);
    expect(view.practiceSet?.items).toHaveLength(4);
    expect(view.practiceSet?.items[0]?.knowledgeItemId).toBe(k1);
  });

  it('AC2 & AC3: deduplicates same idempotencyKey, appends immutable Evidence, and persists ErrorRecords', async () => {
    const partialEvalJson = JSON.stringify({
      outcome: 'partial',
      overallFeedback: '对方能听懂你的意思，但有两处拼写和搭配可以修正。',
      naturalRewrite: 'Just tap water, please. Could we have a few more minutes to look at the menu?',
      corrections: [
        {
          category: 'grammar',
          originalSegment: 'hava',
          suggestedSegment: 'have',
          reasonZh: '拼写错误，应为 have。',
        },
        {
          category: 'chinglish',
          originalSegment: 'watch menu',
          suggestedSegment: 'look at the menu',
          reasonZh: '看菜单用 look at the menu，不用 watch。',
        },
      ],
    });
    const passEvalJson = JSON.stringify({
      outcome: 'pass',
      overallFeedback: '非常地道自然，顺利完成沟通！',
      naturalRewrite: 'Just tap water, please. Could we have a few more minutes to look at the menu?',
      corrections: [],
    });

    const llmMock = jest
      .fn()
      .mockResolvedValueOnce({ content: buildValidPracticeSetJson(), model: 'stub' })
      .mockResolvedValueOnce({ content: partialEvalJson, model: 'stub' })
      .mockResolvedValueOnce({ content: passEvalJson, model: 'stub' });

    const { prisma, service, executor } = setupHarness(llmMock, true);
    const generated = await service.generatePracticeSet(userA, lessonId, {
      idempotencyKey: 'prac-key-0003',
    });
    await executor.execute(generated.practiceSetId);

    const view = await service.getLessonPractice(userA, lessonId);
    const itemId = view.practiceSet!.items[1]!.id;

    const firstAttempt = await service.submitAttempt(userA, itemId, {
      userAnswer: 'Just tap water, please. could we hava a few more minutes to watch menu?',
      assistanceLevel: 'hint',
      idempotencyKey: 'attempt-key-0001',
    });
    expect(firstAttempt.outcome).toBe(EvidenceOutcome.partial);
    expect(firstAttempt.assistanceLevel).toBe(AssistanceLevel.hint);
    expect(firstAttempt.corrections).toHaveLength(2);
    expect(prisma.evidenceRecords.size).toBe(1);
    expect(prisma.errorRecords.size).toBe(2);

    const duplicateAttempt = await service.submitAttempt(userA, itemId, {
      userAnswer: 'Just tap water, please. could we hava a few more minutes to watch menu?',
      assistanceLevel: 'hint',
      idempotencyKey: 'attempt-key-0001',
    });
    expect(duplicateAttempt.evidenceId).toBe(firstAttempt.evidenceId);
    expect(llmMock).toHaveBeenCalledTimes(2);

    const retryAttempt = await service.submitAttempt(userA, itemId, {
      userAnswer: 'Just tap water, please. Could we have a few more minutes to look at the menu?',
      assistanceLevel: 'none',
      idempotencyKey: 'attempt-key-0002',
    });
    expect(retryAttempt.outcome).toBe(EvidenceOutcome.pass);
    expect(retryAttempt.evidenceId).not.toBe(firstAttempt.evidenceId);
    expect(prisma.evidenceRecords.size).toBe(2);
    expect(prisma.evidenceRecords.get(firstAttempt.evidenceId)?.outcome).toBe(
      EvidenceOutcome.partial,
    );
  });

  it('AC4: full_reference pass records assistanceLevel accurately and caps KnowledgeItem at assisted (never independent)', async () => {
    const passEvalJson = JSON.stringify({
      outcome: 'pass',
      overallFeedback: '复述准确清晰，下次可以尝试不看参考自己说。',
      naturalRewrite: 'A table for two, please.',
      corrections: [],
    });

    const llmMock = jest
      .fn()
      .mockResolvedValueOnce({ content: buildValidPracticeSetJson(), model: 'stub' })
      .mockResolvedValueOnce({ content: passEvalJson, model: 'stub' });

    const { prisma, service, executor } = setupHarness(llmMock, true);
    const generated = await service.generatePracticeSet(userA, lessonId, {
      idempotencyKey: 'prac-key-0004',
    });
    await executor.execute(generated.practiceSetId);

    const view = await service.getLessonPractice(userA, lessonId);
    const itemId = view.practiceSet!.items[0]!.id;

    const attempt = await service.submitAttempt(userA, itemId, {
      userAnswer: 'A table for two, please.',
      assistanceLevel: 'full_reference',
      idempotencyKey: 'attempt-key-0003',
    });

    expect(attempt.assistanceLevel).toBe(AssistanceLevel.full_reference);
    expect(prisma.knowledgeItems.get(k1)?.masteryState).toBe(
      KnowledgeMasteryState.assisted,
    );
  });

  it('AC5: enforces user isolation with 404 for another user', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: buildValidPracticeSetJson(),
      model: 'stub',
    });
    const { service, executor } = setupHarness(llmMock, true);
    const generated = await service.generatePracticeSet(userA, lessonId, {
      idempotencyKey: 'prac-key-0005',
    });
    await executor.execute(generated.practiceSetId);
    const view = await service.getLessonPractice(userA, lessonId);
    const itemId = view.practiceSet!.items[0]!.id;

    await expect(service.getLessonPractice(userB, lessonId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.generatePracticeSet(userB, lessonId, { idempotencyKey: 'prac-key-0006' }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.submitAttempt(userB, itemId, {
        userAnswer: 'A table for two, please.',
        assistanceLevel: 'none',
        idempotencyKey: 'attempt-key-0004',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('AC6: returns 502 AI_INVALID_OUTPUT without writing dirty evidence when evaluator fails twice', async () => {
    const invalidEvalJson = JSON.stringify({
      outcome: 'fail',
      overallFeedback: '未达到沟通目的，请重新尝试。',
      naturalRewrite: 'A table for two, please.',
      corrections: [],
    });

    const llmMock = jest
      .fn()
      .mockResolvedValueOnce({ content: buildValidPracticeSetJson(), model: 'stub' })
      .mockResolvedValueOnce({ content: invalidEvalJson, model: 'stub' })
      .mockResolvedValueOnce({ content: invalidEvalJson, model: 'stub' });

    const { prisma, service, executor } = setupHarness(llmMock, true);
    const generated = await service.generatePracticeSet(userA, lessonId, {
      idempotencyKey: 'prac-key-0007',
    });
    await executor.execute(generated.practiceSetId);
    const view = await service.getLessonPractice(userA, lessonId);
    const itemId = view.practiceSet!.items[0]!.id;

    try {
      await service.submitAttempt(userA, itemId, {
        userAnswer: 'hello 123',
        assistanceLevel: 'none',
        idempotencyKey: 'attempt-key-0005',
      });
      fail('Expected HttpException');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(HttpStatus.BAD_GATEWAY);
    }

    expect(prisma.evidenceRecords.size).toBe(0);
    expect(prisma.errorRecords.size).toBe(0);
  });
});
