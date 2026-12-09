import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  ConversationSessionMode,
  ConversationSessionStatus,
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  LessonExpressionRole,
  LessonMaterialStatus,
  LessonProgressStatus,
  LessonSection,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { LessonMaterialGeneratorService } from '../../ai/lesson-material-generator.service';
import { LlmClient } from '../../ai/llm-client.interface';
import { SpeechTranscriptionService } from '../../ai/speech-transcription.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { LearningService } from './learning.service';
import { LessonMaterialExecutorService } from './lesson-material.executor';
import { LessonMaterialJobPayload } from './lesson-material.queue';

interface StoredLesson {
  id: string;
  pathId: string;
  scenarioId: string;
  userId: string;
  title: string;
  summary: string;
  sortOrder: number;
  archivedAt: Date | null;
}

interface StoredMaterial {
  id: string;
  lessonId: string;
  userId: string;
  version: number;
  idempotencyKey: string;
  status: LessonMaterialStatus;
  contentJson: unknown;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredKnowledgeItem {
  id: string;
  userId: string;
  expression: string;
  normalizedText: string;
  usageSlot: KnowledgeUsageSlot;
  meaningZh: string;
  usageNote: string;
  exampleEn: string;
  exampleZh: string;
  masteryState: KnowledgeMasteryState;
}

interface StoredLessonKnowledgeLink {
  id: string;
  lessonId: string;
  materialId: string;
  knowledgeItemId: string;
  groupTitle: string;
  role: LessonExpressionRole;
  sortOrder: number;
}

interface StoredProgress {
  id: string;
  userId: string;
  lessonId: string;
  status: LessonProgressStatus;
  lastSection: LessonSection;
  checkedItemIdsJson: unknown;
  completedAt: Date | null;
}

function createInMemoryLearningPrisma(lessonsSeed: StoredLesson[]) {
  const lessons = new Map<string, StoredLesson>(lessonsSeed.map((l) => [l.id, l]));
  const materials = new Map<string, StoredMaterial>();
  const knowledgeItems = new Map<string, StoredKnowledgeItem>();
  const links = new Map<string, StoredLessonKnowledgeLink>();
  const progressMap = new Map<string, StoredProgress>();
  const passedExams = new Map<string, { completedAt: Date }>();

  const hydrateMaterial = (mat: StoredMaterial) => {
    const lesson = lessons.get(mat.lessonId)!;
    return {
      ...mat,
      lesson: {
        ...lesson,
        previewExpressionsJson: ['A table for two, please.'],
        communicationTask: {
          id: randomUUID(),
          goalDescription: '向服务员说明人数并点水',
          successCriteria: '自然说出人数和饮品需求',
        },
        path: {
          id: lesson.pathId,
          scenarioId: lesson.scenarioId,
          userId: lesson.userId,
          assumptionsJson: ['默认普通餐厅就餐'],
          scenario: {
            id: lesson.scenarioId,
            title: '海外餐厅点餐',
            rawInput: '餐厅点餐',
          },
        },
      },
      user: {
        id: mat.userId,
        profile: { selfAssessedLevel: 'beginner', learningGoal: null },
      },
    };
  };

  const prisma = {
    lessons,
    materials,
    knowledgeItems,
    links,
    progressMap,
    passedExams,
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(prisma),
    conversationSession: {
      findFirst: async ({
        where,
      }: {
        where: { userId: string; lessonId: string; mode?: ConversationSessionMode; passed?: boolean };
      }) => {
        const passed = passedExams.get(`${where.userId}:${where.lessonId}`);
        return passed ? { completedAt: passed.completedAt } : null;
      },
    },
    lesson: {
      findFirst: async ({
        where,
      }: {
        where: { id: string; archivedAt: null; path: { userId: string } };
      }) => {
        const lesson = lessons.get(where.id);
        if (!lesson || lesson.archivedAt !== null || lesson.userId !== where.path.userId) {
          return null;
        }
        const lessonMaterials = Array.from(materials.values())
          .filter((m) => m.lessonId === lesson.id)
          .sort((a, b) => b.version - a.version)
          .slice(0, 1);
        const lessonProgress = Array.from(progressMap.values()).filter(
          (p) => p.lessonId === lesson.id && p.userId === where.path.userId,
        );
        const passed = passedExams.get(`${where.path.userId}:${lesson.id}`);
        return {
          ...lesson,
          path: { id: lesson.pathId, scenarioId: lesson.scenarioId },
          communicationTask: {
            id: randomUUID(),
            goalDescription: '向服务员说明人数并点水',
            successCriteria: '自然说出人数和饮品需求',
          },
          materials: lessonMaterials,
          progress: lessonProgress,
          conversationSessions: passed
            ? [
                {
                  mode: ConversationSessionMode.lesson_exam,
                  status: ConversationSessionStatus.completed,
                  passed: true,
                  completedAt: passed.completedAt,
                },
              ]
            : [],
        };
      },
      findMany: async ({ where }: { where: { pathId: string; archivedAt: null } }) => {
        return Array.from(lessons.values())
          .filter((l) => l.pathId === where.pathId && l.archivedAt === null)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((l) => ({ id: l.id }));
      },
    },
    lessonMaterial: {
      create: async ({ data }: { data: Partial<StoredMaterial> }) => {
        const now = new Date();
        const record: StoredMaterial = {
          id: randomUUID(),
          lessonId: data.lessonId!,
          userId: data.userId!,
          version: data.version!,
          idempotencyKey: data.idempotencyKey!,
          status: data.status ?? LessonMaterialStatus.pending,
          contentJson: data.contentJson ?? null,
          failureCode: data.failureCode ?? null,
          failureMessage: data.failureMessage ?? null,
          createdAt: now,
          updatedAt: now,
        };
        materials.set(record.id, record);
        return record;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredMaterial>;
      }) => {
        const existing = materials.get(where.id)!;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        materials.set(where.id, updated);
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
          const found = materials.get(where.id);
          return found ? hydrateMaterial(found) : null;
        }
        const key = where.userId_lessonId_idempotencyKey;
        if (key) {
          const found = Array.from(materials.values()).find(
            (m) =>
              m.userId === key.userId &&
              m.lessonId === key.lessonId &&
              m.idempotencyKey === key.idempotencyKey,
          );
          return found ? hydrateMaterial(found) : null;
        }
        return null;
      },
      findFirst: async ({
        where,
        orderBy,
      }: {
        where: Partial<StoredMaterial>;
        orderBy?: { version?: 'desc' };
      }) => {
        const matched = Array.from(materials.values()).filter(
          (m) =>
            (where.lessonId === undefined || m.lessonId === where.lessonId) &&
            (where.userId === undefined || m.userId === where.userId) &&
            (where.status === undefined || m.status === where.status),
        );
        if (orderBy?.version === 'desc') {
          matched.sort((a, b) => b.version - a.version);
        }
        return matched[0] ?? null;
      },
    },
    knowledgeItem: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: {
          userId_normalizedText_usageSlot: {
            userId: string;
            normalizedText: string;
            usageSlot: KnowledgeUsageSlot;
          };
        };
        create: Omit<StoredKnowledgeItem, 'id'>;
        update: Partial<StoredKnowledgeItem>;
      }) => {
        const key = where.userId_normalizedText_usageSlot;
        const existing = Array.from(knowledgeItems.values()).find(
          (k) =>
            k.userId === key.userId &&
            k.normalizedText === key.normalizedText &&
            k.usageSlot === key.usageSlot,
        );
        if (existing) {
          const updated = { ...existing, ...update };
          knowledgeItems.set(existing.id, updated);
          return updated;
        }
        const created: StoredKnowledgeItem = { id: randomUUID(), ...create };
        knowledgeItems.set(created.id, created);
        return created;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          userId: string;
          id: { in: string[] };
          masteryState: KnowledgeMasteryState;
        };
        data: { masteryState: KnowledgeMasteryState };
      }) => {
        let count = 0;
        for (const [id, item] of knowledgeItems.entries()) {
          if (
            item.userId === where.userId &&
            where.id.in.includes(id) &&
            item.masteryState === where.masteryState
          ) {
            knowledgeItems.set(id, { ...item, masteryState: data.masteryState });
            count += 1;
          }
        }
        return { count };
      },
    },
    lessonKnowledgeItem: {
      create: async ({ data }: { data: Omit<StoredLessonKnowledgeLink, 'id'> }) => {
        const created: StoredLessonKnowledgeLink = { id: randomUUID(), ...data };
        links.set(created.id, created);
        return created;
      },
      findMany: async ({ where }: { where: { lessonId: string } }) => {
        return Array.from(links.values())
          .filter((l) => l.lessonId === where.lessonId)
          .map((l) => ({ knowledgeItemId: l.knowledgeItemId }));
      },
    },
    lessonProgress: {
      findUnique: async ({
        where,
      }: {
        where: { userId_lessonId: { userId: string; lessonId: string } };
      }) => {
        const key = `${where.userId_lessonId.userId}:${where.userId_lessonId.lessonId}`;
        return progressMap.get(key) ?? null;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId_lessonId: { userId: string; lessonId: string } };
        create: Omit<StoredProgress, 'id'>;
        update: Partial<StoredProgress>;
      }) => {
        const key = `${where.userId_lessonId.userId}:${where.userId_lessonId.lessonId}`;
        const existing = progressMap.get(key);
        if (existing) {
          const updated = { ...existing, ...update };
          progressMap.set(key, updated);
          return updated;
        }
        const created: StoredProgress = { id: randomUUID(), ...create };
        progressMap.set(key, created);
        return created;
      },
    },
  };

  return prisma;
}

const VALID_MATERIAL_JSON = JSON.stringify({
  lessonOverview: '学习海外餐厅入座、等位询问、点水并请求多看几分钟菜单的完整实用表达。',
  groups: [
    {
      title: '入座与等位确认',
      sortOrder: 1,
      expressions: [
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'How many in your party?',
          meaningZh: '请问几位？',
          usageNote: '迎宾最常用问句，party 指同行的人。',
          exampleEn: 'Welcome! How many in your party?',
          exampleZh: '欢迎！请问几位？',
        },
        {
          role: 'speaking',
          usageSlot: 'phrase',
          english: 'A table for two, please.',
          meaningZh: '请给我一张两人桌。',
          usageNote: '简洁地道，直接替换数字即可。',
          exampleEn: 'Hi, a table for two, please.',
          exampleZh: '你好，两人桌谢谢。',
        },
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'Do you have a reservation?',
          meaningZh: '请问您有预约吗？',
          usageNote: '没预约直接回答 No, we do not.',
          exampleEn: 'Do you have a reservation tonight?',
          exampleZh: '请问今晚有预约吗？',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'How long is the wait?',
          meaningZh: '大概需要等多久？',
          usageNote: '排队等位时的自然问法。',
          exampleEn: 'How long is the wait for a table of two?',
          exampleZh: '两人桌大概需要等多久？',
        },
      ],
    },
    {
      title: '带位与选座',
      sortOrder: 2,
      expressions: [
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'Right this way, please.',
          meaningZh: '请这边走。',
          usageNote: '带位常用语。',
          exampleEn: 'Right this way, please. Here is your table.',
          exampleZh: '请这边走，这是您的桌位。',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'Could we sit by the window if possible?',
          meaningZh: '方便的话我们可以坐窗边吗？',
          usageNote: '句尾加 if possible 显得很客气。',
          exampleEn: 'Could we sit by the window if possible?',
          exampleZh: '如果方便我们可以坐窗边吗？',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'Could we see the menu, please?',
          meaningZh: '可以给我们看一下菜单吗？',
          usageNote: '礼貌向服务员要菜单。',
          exampleEn: 'Excuse me, could we see the menu, please?',
          exampleZh: '不好意思，可以给我们看下菜单吗？',
        },
      ],
    },
    {
      title: '饮品与菜单沟通',
      sortOrder: 3,
      expressions: [
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'Can I start you off with something to drink?',
          meaningZh: '先来点喝的吗？',
          usageNote: '入座后服务员第一句常见问法。',
          exampleEn: 'Can I start you off with something to drink?',
          exampleZh: '先来点喝的吗？',
        },
        {
          role: 'speaking',
          usageSlot: 'phrase',
          english: 'Just tap water, please.',
          meaningZh: '只要普通饮用水就好。',
          usageNote: 'tap water 是免费饮用水。',
          exampleEn: 'Just tap water, please.',
          exampleZh: '普通饮用水就好。',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'Could we have a few more minutes to look at the menu?',
          meaningZh: '我们可以再看几分钟菜单吗？',
          usageNote: '用 look at the menu，不用 watch menu。',
          exampleEn: 'Could we have a few more minutes to look at the menu?',
          exampleZh: '我们能再看几分钟菜单吗？',
        },
      ],
    },
  ],
  dialogue: {
    setting: '周五晚上没预约走进西餐厅，沟通等位、选座、点水并再看一会儿菜单。',
    turns: [
      {
        speaker: 'Host',
        isLearner: false,
        english: 'Good evening! Do you have a reservation?',
        chinese: '晚上好！请问您有预约吗？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'No, we do not. A table for two, please. How long is the wait?',
        chinese: '没有预约。两人桌，请问要等多久？',
      },
      {
        speaker: 'Host',
        isLearner: false,
        english: 'How many in your party? Just two? We have a table ready now.',
        chinese: '请问几位？就两位吗？我们刚好有空桌。',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Could we sit by the window if possible?',
        chinese: '方便的话可以坐窗边吗？',
      },
      {
        speaker: 'Host',
        isLearner: false,
        english: 'Sure! Right this way, please.',
        chinese: '没问题！请这边走。',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Thank you. Could we see the menu, please?',
        chinese: '谢谢。可以给我们看下菜单吗？',
      },
      {
        speaker: 'Waiter',
        isLearner: false,
        english: 'Here you go! Can I start you off with something to drink?',
        chinese: '给您！先来点喝的吗？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Just tap water, please.',
        chinese: '只要普通饮用水就好。',
      },
      {
        speaker: 'Waiter',
        isLearner: false,
        english: 'Of course. Are you ready to order food?',
        chinese: '好的。现在要点菜吗？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Could we have a few more minutes to look at the menu?',
        chinese: '我们可以再看几分钟菜单吗？',
      },
    ],
  },
});

describe('Learning I2 Acceptance Criteria [auto]', () => {
  const userA = randomUUID();
  const userB = randomUUID();
  const pathA = randomUUID();
  const scenarioA = randomUUID();
  const lesson1Id = randomUUID();
  const lesson2Id = randomUUID();

  function setupHarness(llmMock: jest.Mock) {
    const prisma = createInMemoryLearningPrisma([
      {
        id: lesson1Id,
        pathId: pathA,
        scenarioId: scenarioA,
        userId: userA,
        title: '入座与饮品',
        summary: '说明人数并点水',
        sortOrder: 1,
        archivedAt: null,
      },
      {
        id: lesson2Id,
        pathId: pathA,
        scenarioId: scenarioA,
        userId: userA,
        title: '点主菜与结账',
        summary: '完成点单与买单',
        sortOrder: 2,
        archivedAt: null,
      },
    ]);

    const aiQuota = {
      assertAndConsume: jest.fn().mockResolvedValue(undefined),
    } as unknown as AiQuotaService;

    const queuedJobs: Array<{ materialId: string; jobId: string }> = [];
    const queue = {
      add: jest.fn(async (_name: string, payload: LessonMaterialJobPayload, opts: { jobId: string }) => {
        queuedJobs.push({ materialId: payload.materialId, jobId: opts.jobId });
      }),
    } as unknown as Queue<LessonMaterialJobPayload>;

    const llmClient: LlmClient = { completeJson: llmMock };
    const sttClient = { transcribe: jest.fn() };
    const speechTranscription = new SpeechTranscriptionService(aiQuota, sttClient);
    const generator = new LessonMaterialGeneratorService(llmClient);
    const service = new LearningService(
      prisma as unknown as PrismaService,
      aiQuota,
      speechTranscription,
      queue,
    );
    const executor = new LessonMaterialExecutorService(
      prisma as unknown as PrismaService,
      generator,
    );

    return {
      prisma,
      aiQuota,
      queue,
      queuedJobs,
      sttClient,
      service,
      executor,
    };
  }

  it('AC1 & AC2: generates material, persists deduplicated KnowledgeItems across lessons', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_MATERIAL_JSON,
      model: 'stub',
    });
    const { prisma, service, executor } = setupHarness(llmMock);

    const first = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'mat-key-0001',
    });
    expect(first.status).toBe(LessonMaterialStatus.pending);
    await executor.execute(first.materialId);

    const detail1 = await service.getLessonMaterial(userA, lesson1Id);
    expect(detail1.material?.status).toBe(LessonMaterialStatus.succeeded);
    expect(detail1.material?.content?.groups).toHaveLength(3);
    expect(detail1.material?.content?.dialogue.turns).toHaveLength(10);
    expect(detail1.nextLessonId).toBe(lesson2Id);
    expect(prisma.knowledgeItems.size).toBe(10);
    expect(prisma.links.size).toBe(10);

    const second = await service.generateMaterial(userA, lesson2Id, {
      idempotencyKey: 'mat-key-0002',
    });
    await executor.execute(second.materialId);

    expect(prisma.knowledgeItems.size).toBe(10);
    expect(prisma.links.size).toBe(20);
  });

  it('AC3: blocks concurrent pending with 409 and returns existing succeeded without re-invoking LLM', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_MATERIAL_JSON,
      model: 'stub',
    });
    const { service, executor, aiQuota } = setupHarness(llmMock);

    const first = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'mat-key-0003',
    });

    await expect(
      service.generateMaterial(userA, lesson1Id, {
        idempotencyKey: 'mat-key-0004',
      }),
    ).rejects.toThrow(ConflictException);

    await executor.execute(first.materialId);
    expect(llmMock).toHaveBeenCalledTimes(1);

    const repeated = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'mat-key-0005',
      forceRegenerate: false,
    });
    expect(repeated.alreadyReady).toBe(true);
    expect(repeated.materialId).toBe(first.materialId);
    expect(llmMock).toHaveBeenCalledTimes(1);
    expect(aiQuota.assertAndConsume).toHaveBeenCalledTimes(1);
  });

  it('AC4: marks material failed with AI_INVALID_OUTPUT without dirty KnowledgeItems and recovers on retry', async () => {
    const llmMock = jest
      .fn()
      .mockResolvedValueOnce({ content: '{bad json', model: 'stub' })
      .mockResolvedValueOnce({ content: JSON.stringify({ groups: [] }), model: 'stub' })
      .mockResolvedValueOnce({ content: VALID_MATERIAL_JSON, model: 'stub' });

    const { prisma, service, executor } = setupHarness(llmMock);

    const first = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'mat-key-0006',
    });
    await executor.execute(first.materialId);

    const failed = await service.getLessonMaterial(userA, lesson1Id);
    expect(failed.material?.status).toBe(LessonMaterialStatus.failed);
    expect(failed.material?.failureCode).toBe('AI_INVALID_OUTPUT');
    expect(prisma.knowledgeItems.size).toBe(0);

    const retry = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'mat-key-0007',
    });
    expect(retry.version).toBe(2);
    await executor.execute(retry.materialId);

    const recovered = await service.getLessonMaterial(userA, lesson1Id);
    expect(recovered.material?.status).toBe(LessonMaterialStatus.succeeded);
    expect(prisma.knowledgeItems.size).toBe(10);
  });

  it('AC5: enforces user isolation with 404 for another user', async () => {
    const llmMock = jest.fn();
    const { service } = setupHarness(llmMock);

    await expect(service.getLessonMaterial(userB, lesson1Id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.generateMaterial(userB, lesson1Id, { idempotencyKey: 'mat-key-0008' }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.updateProgress(userB, lesson1Id, { status: 'in_progress' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('AC6: rejects manual completed status, persists reading progress, and derives completed from passed lesson_exam', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_MATERIAL_JSON,
      model: 'stub',
    });
    const { prisma, service, executor } = setupHarness(llmMock);

    const first = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'mat-key-0009',
    });
    await executor.execute(first.materialId);

    const allItems = Array.from(prisma.knowledgeItems.values());
    const alreadyIndependent = allItems[0]!;
    prisma.knowledgeItems.set(alreadyIndependent.id, {
      ...alreadyIndependent,
      masteryState: KnowledgeMasteryState.independent,
    });

    await expect(
      service.updateProgress(userA, lesson1Id, { status: 'completed' }),
    ).rejects.toThrow(BadRequestException);

    const checkedIds = allItems.slice(0, 4).map((i) => i.id);
    const saved = await service.updateProgress(userA, lesson1Id, {
      status: 'in_progress',
      lastSection: 'dialogue',
      checkedItemIds: checkedIds,
    });

    expect(saved.status).toBe(LessonProgressStatus.in_progress);
    expect(saved.lastSection).toBe(LessonSection.dialogue);
    expect(saved.checkedItemIds).toHaveLength(4);
    expect(saved.completedAt).toBeNull();

    const refreshedBeforeExam = await service.getLessonMaterial(userA, lesson1Id);
    expect(refreshedBeforeExam.progress.status).toBe(LessonProgressStatus.in_progress);
    expect(refreshedBeforeExam.progress.checkedItemIds).toEqual(checkedIds);

    expect(prisma.knowledgeItems.get(alreadyIndependent.id)?.masteryState).toBe(
      KnowledgeMasteryState.independent,
    );
    for (const item of allItems.slice(1)) {
      expect(prisma.knowledgeItems.get(item.id)?.masteryState).toBe(
        KnowledgeMasteryState.exposed,
      );
    }

    // Once lesson_exam is passed, reading material derives completed status and updateProgress preserves it
    const passedAt = new Date('2026-12-07T08:00:00.000Z');
    prisma.passedExams.set(`${userA}:${lesson1Id}`, { completedAt: passedAt });
    const refreshedAfterExam = await service.getLessonMaterial(userA, lesson1Id);
    expect(refreshedAfterExam.progress.status).toBe(LessonProgressStatus.completed);
    expect(refreshedAfterExam.progress.completedAt).toBe(passedAt.toISOString());

    const updatedAfterExam = await service.updateProgress(userA, lesson1Id, {
      lastSection: 'expressions',
    });
    expect(updatedAfterExam.status).toBe(LessonProgressStatus.completed);
  });

  it('I6 shadowing check enforces ownership, validates targetText, returns word diff, and never mutates DB', async () => {
    const llmMock = jest.fn();
    const { prisma, sttClient, service } = setupHarness(llmMock);
    const validAudio = {
      buffer: Buffer.from('fake-m4a'),
      originalname: 'shadow.m4a',
      mimetype: 'audio/mp4',
      size: 8,
    };

    await expect(
      service.checkShadowing(
        userB,
        lesson1Id,
        { targetText: "I'm here for sightseeing." },
        validAudio,
      ),
    ).rejects.toThrow(NotFoundException);
    expect(sttClient.transcribe).not.toHaveBeenCalled();

    await expect(
      service.checkShadowing(
        userA,
        lesson1Id,
        { targetText: '只有中文没有英文' },
        validAudio,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(sttClient.transcribe).not.toHaveBeenCalled();

    sttClient.transcribe.mockResolvedValueOnce({
      transcript: 'I am here for sightseeing',
      durationMs: 1400,
      model: 'FunAudioLLM/SenseVoiceSmall',
    });

    const result = await service.checkShadowing(
      userA,
      lesson1Id,
      { targetText: "I'm here for sightseeing." },
      validAudio,
    );

    expect(result.matchRatio).toBe(1);
    expect(result.isCloseMatch).toBe(true);
    expect(result.missingWords).toEqual([]);
    expect(result.tokens.every((t) => t.status === 'matched')).toBe(true);
    expect(prisma.progressMap.size).toBe(0);
    expect(prisma.knowledgeItems.size).toBe(0);
  });
});
