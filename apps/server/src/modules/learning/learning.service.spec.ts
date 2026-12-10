import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationSessionMode,
  ConversationSessionStatus,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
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
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import { LearningService } from './learning.service';
import { LessonMaterialExecutorService } from './lesson-material.executor';
import { LessonMaterialJobPayload } from './lesson-material.queue';
import { StoredListeningJson } from './listening.types';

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
  kind: KnowledgeKind;
  expression: string;
  normalizedText: string;
  usageSlot: KnowledgeUsageSlot;
  meaningZh: string;
  usageNote: string;
  exampleEn: string;
  exampleZh: string;
  listeningJson: unknown;
  masteryState: KnowledgeMasteryState;
  lastReviewedAt: Date | null;
  nextReviewAt: Date | null;
}

interface StoredEvidenceRecord {
  id: string;
  userId: string;
  lessonId: string | null;
  knowledgeItemId: string | null;
  idempotencyKey: string;
  sourceType: EvidenceSourceType;
  assistanceLevel: AssistanceLevel;
  userAnswer: string;
  outcome: EvidenceOutcome;
  feedbackJson: unknown;
  createdAt: Date;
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
  const evidenceRecords = new Map<string, StoredEvidenceRecord>();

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
    evidenceRecords,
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
      findFirst: async ({
        where,
        select,
      }: {
        where: { id: string; userId: string };
        select?: {
          lessonLinks?: { where?: { lessonId?: string } };
        };
      }) => {
        const item = knowledgeItems.get(where.id);
        if (!item || item.userId !== where.userId) {
          return null;
        }
        const allItemLinks = Array.from(links.values()).filter(
          (l) => l.knowledgeItemId === item.id,
        );
        const filterLessonId = select?.lessonLinks?.where?.lessonId;
        const filteredLinks = filterLessonId
          ? allItemLinks.filter((l) => l.lessonId === filterLessonId)
          : allItemLinks;
        return {
          ...item,
          lessonLinks: filteredLinks,
          _count: { lessonLinks: allItemLinks.length },
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredKnowledgeItem>;
      }) => {
        const existing = knowledgeItems.get(where.id)!;
        const updated = { ...existing, ...data };
        knowledgeItems.set(where.id, updated);
        return updated;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: {
          userId_kind_normalizedText_usageSlot: {
            userId: string;
            kind: KnowledgeKind;
            normalizedText: string;
            usageSlot: KnowledgeUsageSlot;
          };
        };
        create: Omit<StoredKnowledgeItem, 'id' | 'lastReviewedAt' | 'nextReviewAt'>;
        update: Partial<StoredKnowledgeItem>;
      }) => {
        const key = where.userId_kind_normalizedText_usageSlot;
        const existing = Array.from(knowledgeItems.values()).find(
          (k) =>
            k.userId === key.userId &&
            k.kind === key.kind &&
            k.normalizedText === key.normalizedText &&
            k.usageSlot === key.usageSlot,
        );
        if (existing) {
          const updated = { ...existing, ...update };
          knowledgeItems.set(existing.id, updated);
          return updated;
        }
        const created: StoredKnowledgeItem = {
          id: randomUUID(),
          ...create,
          listeningJson: create.listeningJson ?? null,
          lastReviewedAt: null,
          nextReviewAt: null,
        };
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
    evidenceRecord: {
      findUnique: async ({
        where,
      }: {
        where: {
          userId_knowledgeItemId_sourceType_idempotencyKey?: {
            userId: string;
            knowledgeItemId: string;
            sourceType: EvidenceSourceType;
            idempotencyKey: string;
          };
        };
      }) => {
        const key = where.userId_knowledgeItemId_sourceType_idempotencyKey;
        if (!key) return null;
        return (
          Array.from(evidenceRecords.values()).find(
            (ev) =>
              ev.userId === key.userId &&
              ev.knowledgeItemId === key.knowledgeItemId &&
              ev.sourceType === key.sourceType &&
              ev.idempotencyKey === key.idempotencyKey,
          ) ?? null
        );
      },
      findMany: async ({
        where,
      }: {
        where: { userId: string; knowledgeItemId: string };
      }) => {
        return Array.from(evidenceRecords.values())
          .filter(
            (ev) =>
              ev.userId === where.userId &&
              ev.knowledgeItemId === where.knowledgeItemId,
          )
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      },
      create: async ({ data }: { data: Partial<StoredEvidenceRecord> }) => {
        const created: StoredEvidenceRecord = {
          id: randomUUID(),
          userId: data.userId!,
          lessonId: data.lessonId ?? null,
          knowledgeItemId: data.knowledgeItemId ?? null,
          idempotencyKey: data.idempotencyKey!,
          sourceType: data.sourceType!,
          assistanceLevel: data.assistanceLevel!,
          userAnswer: data.userAnswer!,
          outcome: data.outcome!,
          feedbackJson: data.feedbackJson ?? {},
          createdAt: new Date(),
        };
        evidenceRecords.set(created.id, created);
        return created;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredEvidenceRecord>;
      }) => {
        const existing = evidenceRecords.get(where.id)!;
        const updated = { ...existing, ...data };
        evidenceRecords.set(where.id, updated);
        return updated;
      },
    },
    errorRecord: {
      findMany: async () => [],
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
  lessonOverview: '学习海外餐厅入座、等位询问、点水、听懂对方常问并请求多看几分钟菜单的实用表达。',
  groups: [
    {
      title: '入座与等位确认',
      sortOrder: 1,
      expressions: [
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
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'We do not have a reservation.',
          meaningZh: '我们没有预约。',
          usageNote: '没预约直接回答。',
          exampleEn: 'Hi, we do not have a reservation tonight.',
          exampleZh: '你好，我们今晚没有预约。',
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
      title: '选座与菜单沟通',
      sortOrder: 2,
      expressions: [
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
  listeningIntents: [
    {
      meaningZh: '询问你们一共几位用餐',
      usageNote: '直接报出人数即可。',
      variants: [
        { text: 'How many in your party?', style: 'standard' },
        { text: 'Just the two of you tonight?', style: 'casual' },
        { text: 'How many guests will be dining together?', style: 'paraphrase' },
      ],
      distractorsZh: ['询问有没有提前预约', '询问要不要坐室外', '询问是否现在结账'],
      suggestedResponses: [
        { en: 'Just two of us, please.', zh: '就我们两位，谢谢。' },
      ],
    },
    {
      meaningZh: '询问是否先点一些饮品',
      usageNote: '可以先要普通饮用水。',
      variants: [
        { text: 'Can I start you off with something to drink?', style: 'standard' },
        { text: 'Anything to sip on while you look?', style: 'casual' },
        { text: 'Would you care for any beverages first?', style: 'paraphrase' },
      ],
      distractorsZh: ['询问有没有食物过敏', '询问要不要加甜点', '询问是否需要打包'],
      suggestedResponses: [
        { en: 'Just tap water, please.', zh: '先来两杯普通饮用水就好。' },
      ],
    },
    {
      meaningZh: '告知现在需要排队等位',
      usageNote: '可以询问大概需要等多久。',
      variants: [
        { text: 'Do you want full coverage?', style: 'standard' },
        { text: 'Want the complete protection plan?', style: 'casual' },
        { text: 'Should we include comprehensive insurance today?', style: 'paraphrase' },
      ],
      distractorsZh: ['告知今天已经打烊', '告知窗边座位已留好', '告知需要提前付定金'],
      suggestedResponses: [
        { en: 'Basic coverage is fine, thanks.', zh: '基础保险就好，谢谢。' },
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
    const masteryDerivation = new MasteryDerivationService(
      prisma as unknown as PrismaService,
    );
    const generator = new LessonMaterialGeneratorService(llmClient);
    const service = new LearningService(
      prisma as unknown as PrismaService,
      aiQuota,
      speechTranscription,
      masteryDerivation,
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
    expect(detail1.material?.content?.groups).toHaveLength(2);
    expect(detail1.material?.content?.listeningIntents).toHaveLength(3);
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

  it('I9 AC1 & AC2: persists listening_intent with non-null listeningJson, hides correctOptionId on GET material, and isolates same text across kinds', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_MATERIAL_JSON,
      model: 'stub',
    });
    const { prisma, service, executor } = setupHarness(llmMock);

    // Pre-seed an expression item with the exact same text as listeningIntent #3
    const existingExprId = randomUUID();
    prisma.knowledgeItems.set(existingExprId, {
      id: existingExprId,
      userId: userA,
      kind: KnowledgeKind.expression,
      expression: 'Do you want full coverage?',
      normalizedText: 'do you want full coverage?',
      usageSlot: KnowledgeUsageSlot.sentence,
      meaningZh: '你需要全险吗？（主动表达）',
      usageNote: '表达记录',
      exampleEn: 'Do you want full coverage?',
      exampleZh: '你需要全险吗？',
      listeningJson: null,
      masteryState: KnowledgeMasteryState.retained,
      lastReviewedAt: null,
      nextReviewAt: null,
    });

    const gen = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'i9-mat-key-001',
    });
    await executor.execute(gen.materialId);

    const listeningItems = Array.from(prisma.knowledgeItems.values()).filter(
      (item) => item.kind === KnowledgeKind.listening_intent,
    );
    expect(listeningItems).toHaveLength(3);
    for (const li of listeningItems) {
      expect(li.listeningJson).toBeTruthy();
      const link = Array.from(prisma.links.values()).find(
        (l) => l.knowledgeItemId === li.id,
      );
      expect(link?.role).toBe(LessonExpressionRole.listening);
    }

    // Both expression and listening_intent with "do you want full coverage?" coexist independently
    const matchingTextItems = Array.from(prisma.knowledgeItems.values()).filter(
      (item) => item.normalizedText === 'do you want full coverage?',
    );
    expect(matchingTextItems).toHaveLength(2);
    expect(prisma.knowledgeItems.get(existingExprId)?.masteryState).toBe(
      KnowledgeMasteryState.retained,
    );

    const detail = await service.getLessonMaterial(userA, lesson1Id);
    expect(detail.material?.content?.listeningIntents).toHaveLength(3);
    for (const intent of detail.material!.content!.listeningIntents!) {
      expect('correctOptionId' in intent).toBe(false);
    }
  });

  it('I9 AC4, AC5, AC6, AC10: handles listening-checks grading, mastery derivation, idempotency, validation, kind mismatch, and ownership', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_MATERIAL_JSON,
      model: 'stub',
    });
    const { prisma, service, executor } = setupHarness(llmMock);

    const gen = await service.generateMaterial(userA, lesson1Id, {
      idempotencyKey: 'i9-mat-key-002',
    });
    await executor.execute(gen.materialId);

    const listeningItems = Array.from(prisma.knowledgeItems.values()).filter(
      (item) => item.kind === KnowledgeKind.listening_intent,
    );
    const exprItem = Array.from(prisma.knowledgeItems.values()).find(
      (item) => item.kind === KnowledgeKind.expression,
    )!;
    const intent1 = listeningItems[0]!;
    const intent2 = listeningItems[1]!;
    const intent3 = listeningItems[2]!;
    const json1 = intent1.listeningJson as StoredListeningJson;
    const json2 = intent2.listeningJson as StoredListeningJson;
    const json3 = intent3.listeningJson as StoredListeningJson;

    // 1. Correct + usedAssistance=false -> pass, none, independent; duplicate returns alreadyExists=true
    const passRes = await service.submitListeningCheck(userA, lesson1Id, {
      knowledgeItemId: intent1.id,
      variantId: 'v1',
      selectedOptionId: json1.correctOptionId,
      usedAssistance: false,
      idempotencyKey: 'idem-listen-001',
    });
    expect(passRes.alreadyExists).toBe(false);
    expect(passRes.data.outcome).toBe(EvidenceOutcome.pass);
    expect(passRes.data.assistanceLevel).toBe(AssistanceLevel.none);
    expect(passRes.data.newMasteryState).toBe(KnowledgeMasteryState.independent);
    expect(prisma.evidenceRecords.size).toBe(1);

    const dupRes = await service.submitListeningCheck(userA, lesson1Id, {
      knowledgeItemId: intent1.id,
      variantId: 'v1',
      selectedOptionId: json1.correctOptionId,
      usedAssistance: false,
      idempotencyKey: 'idem-listen-001',
    });
    expect(dupRes.alreadyExists).toBe(true);
    expect(dupRes.data.evidenceId).toBe(passRes.data.evidenceId);
    expect(prisma.evidenceRecords.size).toBe(1);

    // 2. Correct + usedAssistance=true -> hint, assisted
    const assistedRes = await service.submitListeningCheck(userA, lesson1Id, {
      knowledgeItemId: intent2.id,
      variantId: 'v2',
      selectedOptionId: json2.correctOptionId,
      usedAssistance: true,
      idempotencyKey: 'idem-listen-002',
    });
    expect(assistedRes.data.outcome).toBe(EvidenceOutcome.pass);
    expect(assistedRes.data.assistanceLevel).toBe(AssistanceLevel.hint);
    expect(assistedRes.data.newMasteryState).toBe(KnowledgeMasteryState.assisted);

    // 3. Wrong option -> fail
    const wrongOptionId = json3.options.find(
      (o) => o.id !== json3.correctOptionId,
    )!.id;
    const failRes = await service.submitListeningCheck(userA, lesson1Id, {
      knowledgeItemId: intent3.id,
      variantId: 'v1',
      selectedOptionId: wrongOptionId,
      usedAssistance: false,
      idempotencyKey: 'idem-listen-003',
    });
    expect(failRes.alreadyExists).toBe(false);
    expect(failRes.data.outcome).toBe(EvidenceOutcome.fail);
    expect(failRes.data.correctOptionId).toBe(json3.correctOptionId);

    // 4. Invalid variantId -> 400
    await expect(
      service.submitListeningCheck(userA, lesson1Id, {
        knowledgeItemId: intent1.id,
        variantId: 'v99',
        selectedOptionId: json1.correctOptionId,
        usedAssistance: false,
        idempotencyKey: 'idem-listen-004',
      }),
    ).rejects.toThrow(BadRequestException);

    // 5. Unlinked intent (intent belongs to lesson1, submitted to lesson2) -> 404
    await expect(
      service.submitListeningCheck(userA, lesson2Id, {
        knowledgeItemId: intent1.id,
        variantId: 'v1',
        selectedOptionId: json1.correctOptionId,
        usedAssistance: false,
        idempotencyKey: 'idem-listen-005',
      }),
    ).rejects.toThrow(NotFoundException);

    // 6. Expression item -> 409 KNOWLEDGE_KIND_MISMATCH
    await expect(
      service.submitListeningCheck(userA, lesson1Id, {
        knowledgeItemId: exprItem.id,
        variantId: 'v1',
        selectedOptionId: 'a',
        usedAssistance: false,
        idempotencyKey: 'idem-listen-006',
      }),
    ).rejects.toThrow(ConflictException);

    // 7. User B -> 404 NOT_FOUND
    await expect(
      service.submitListeningCheck(userB, lesson1Id, {
        knowledgeItemId: intent1.id,
        variantId: 'v1',
        selectedOptionId: json1.correctOptionId,
        usedAssistance: false,
        idempotencyKey: 'idem-listen-007',
      }),
    ).rejects.toThrow(NotFoundException);

    // 8. Progress accepts lastSection = 'listening'
    const progress = await service.updateProgress(userA, lesson1Id, {
      lastSection: 'listening',
    });
    expect(progress.lastSection).toBe(LessonSection.listening);
  });
});
