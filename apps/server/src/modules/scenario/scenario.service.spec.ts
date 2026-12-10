import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationSessionMode,
  ConversationSessionStatus,
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  LearningPathStatus,
  LessonExpressionRole,
  LessonMaterialStatus,
  LessonProgressStatus,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { LlmClient } from '../../ai/llm-client.interface';
import { ScenarioPlanGeneratorService } from '../../ai/scenario-plan-generator.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { ScenarioPlanExecutorService } from './scenario-plan.executor';
import { ScenarioPlanJobPayload } from './scenario-plan.queue';
import { SCENARIO_PRESETS } from './scenario-presets';
import { ScenarioService } from './scenario.service';

interface StoredScenario {
  id: string;
  userId: string;
  title: string;
  rawInput: string;
  presetCode: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredPath {
  id: string;
  scenarioId: string;
  userId: string;
  version: number;
  idempotencyKey: string;
  status: LearningPathStatus;
  assumptionsJson: unknown;
  userFeedback: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredModule {
  id: string;
  pathId: string;
  title: string;
  sortOrder: number;
}

interface StoredLesson {
  id: string;
  pathId: string;
  moduleId: string | null;
  title: string;
  summary: string;
  previewExpressionsJson: unknown;
  sortOrder: number;
  archivedAt: Date | null;
}

interface StoredTask {
  id: string;
  lessonId: string;
  goalDescription: string;
  successCriteria: string;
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

interface StoredLessonKnowledgeItem {
  id: string;
  lessonId: string;
  materialId: string;
  knowledgeItemId: string;
  groupTitle: string;
  role: LessonExpressionRole;
  sortOrder: number;
}

function createInMemoryPrisma() {
  const scenarios = new Map<string, StoredScenario>();
  const paths = new Map<string, StoredPath>();
  const modules = new Map<string, StoredModule>();
  const lessons = new Map<string, StoredLesson>();
  const tasks = new Map<string, StoredTask>();
  const materials = new Map<string, StoredMaterial>();
  const knowledgeItems = new Map<string, StoredKnowledgeItem>();
  const lessonKnowledgeItems = new Map<string, StoredLessonKnowledgeItem>();
  const progresses = new Map<string, LessonProgressStatus>();
  const passedLessonExams = new Set<string>();
  const passedScenarioExams = new Map<string, AssistanceLevel[]>();

  const hydratePath = (path: StoredPath) => {
    const pathModules = Array.from(modules.values())
      .filter((m) => m.pathId === path.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const pathLessons = Array.from(lessons.values())
      .filter((l) => l.pathId === path.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((lesson) => {
        const status = progresses.get(`${path.userId}:${lesson.id}`);
        const passed = passedLessonExams.has(`${path.userId}:${lesson.id}`);
        return {
          ...lesson,
          progress: status ? [{ status }] : [],
          conversationSessions: passed
            ? [
                {
                  mode: ConversationSessionMode.lesson_exam,
                  status: ConversationSessionStatus.completed,
                  passed: true,
                },
              ]
            : [],
          communicationTask:
            Array.from(tasks.values()).find((t) => t.lessonId === lesson.id) ?? null,
          materials: Array.from(materials.values())
            .filter(
              (m) =>
                m.lessonId === lesson.id &&
                m.status === LessonMaterialStatus.succeeded,
            )
            .slice(0, 1)
            .map((m) => ({ status: m.status })),
        };
      });

    const scenarioExamPasses = passedScenarioExams.get(`${path.userId}:${path.id}`) ?? [];

    return {
      ...path,
      scenario: scenarios.get(path.scenarioId)!,
      user: { id: path.userId, profile: null },
      conversationSessions: scenarioExamPasses.map((level) => ({
        highestAssistanceLevel: level,
      })),
      modules: pathModules,
      lessons: pathLessons,
    };
  };

  const prisma = {
    scenarios,
    paths,
    modules,
    lessons,
    tasks,
    materials,
    knowledgeItems,
    lessonKnowledgeItems,
    progresses,
    passedLessonExams,
    passedScenarioExams,
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(prisma),
    scenario: {
      findMany: async ({
        where,
      }: {
        where: { userId?: string; archivedAt?: null };
      }) => {
        return Array.from(scenarios.values())
          .filter(
            (s) =>
              (where.userId === undefined || s.userId === where.userId) &&
              (where.archivedAt === undefined || s.archivedAt === where.archivedAt),
          )
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
          .map((scenario) => {
            const latestPaths = Array.from(paths.values())
              .filter((p) => p.scenarioId === scenario.id)
              .sort((a, b) => b.version - a.version)
              .slice(0, 1)
              .map((p) => {
                const pathLessons = Array.from(lessons.values())
                  .filter((l) => l.pathId === p.id && l.archivedAt === null)
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((lesson) => {
                    const ownerId = where.userId ?? scenario.userId;
                    const status = progresses.get(`${ownerId}:${lesson.id}`);
                    const passed = passedLessonExams.has(`${ownerId}:${lesson.id}`);
                    return {
                      id: lesson.id,
                      title: lesson.title,
                      progress: status ? [{ status }] : [],
                      conversationSessions: passed
                        ? [
                            {
                              mode: ConversationSessionMode.lesson_exam,
                              status: ConversationSessionStatus.completed,
                              passed: true,
                            },
                          ]
                        : [],
                    };
                  });
                const scenarioExamPasses =
                  passedScenarioExams.get(`${where.userId ?? scenario.userId}:${p.id}`) ?? [];
                return {
                  ...p,
                  conversationSessions: scenarioExamPasses.map((level, idx) => ({
                    id: `se-${idx}`,
                    highestAssistanceLevel: level,
                  })),
                  lessons: pathLessons,
                };
              });
            return { ...scenario, paths: latestPaths };
          });
      },
      create: async ({ data }: { data: Partial<StoredScenario> }) => {
        const now = new Date();
        const record: StoredScenario = {
          id: randomUUID(),
          userId: data.userId!,
          title: data.title!,
          rawInput: data.rawInput!,
          presetCode: data.presetCode ?? null,
          archivedAt: data.archivedAt ?? null,
          createdAt: now,
          updatedAt: now,
        };
        scenarios.set(record.id, record);
        return record;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredScenario>;
      }) => {
        const existing = scenarios.get(where.id)!;
        const updated = { ...existing, ...data, updatedAt: data.updatedAt ?? new Date() };
        scenarios.set(where.id, updated);
        return updated;
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { id?: string; userId?: string; archivedAt?: null };
        include?: { paths?: unknown };
      }) => {
        const found = Array.from(scenarios.values()).find(
          (s) =>
            (where.id === undefined || s.id === where.id) &&
            (where.userId === undefined || s.userId === where.userId) &&
            (where.archivedAt === undefined || s.archivedAt === where.archivedAt),
        );
        if (!found) return null;
        if (!include?.paths) return found;

        const latestPaths = Array.from(paths.values())
          .filter((p) => p.scenarioId === found.id)
          .sort((a, b) => b.version - a.version)
          .slice(0, 1)
          .map((p) => {
            const hydrated = hydratePath(p);
            return {
              ...hydrated,
              lessons: hydrated.lessons.filter((l) => l.archivedAt === null),
            };
          });

        return { ...found, paths: latestPaths };
      },
    },
    learningPath: {
      create: async ({ data }: { data: Partial<StoredPath> }) => {
        const now = new Date();
        const record: StoredPath = {
          id: randomUUID(),
          scenarioId: data.scenarioId!,
          userId: data.userId!,
          version: data.version!,
          idempotencyKey: data.idempotencyKey!,
          status: data.status ?? LearningPathStatus.pending,
          assumptionsJson: data.assumptionsJson ?? [],
          userFeedback: data.userFeedback ?? null,
          failureCode: data.failureCode ?? null,
          failureMessage: data.failureMessage ?? null,
          createdAt: now,
          updatedAt: now,
        };
        paths.set(record.id, record);
        return record;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredPath>;
      }) => {
        const existing = paths.get(where.id)!;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        paths.set(where.id, updated);
        return updated;
      },
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          userId_scenarioId_idempotencyKey?: {
            userId: string;
            scenarioId: string;
            idempotencyKey: string;
          };
        };
      }) => {
        if (where.id) {
          const found = paths.get(where.id);
          return found ? hydratePath(found) : null;
        }
        if (where.userId_scenarioId_idempotencyKey) {
          const key = where.userId_scenarioId_idempotencyKey;
          const found = Array.from(paths.values()).find(
            (p) =>
              p.userId === key.userId &&
              p.scenarioId === key.scenarioId &&
              p.idempotencyKey === key.idempotencyKey,
          );
          return found ? hydratePath(found) : null;
        }
        return null;
      },
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const found = paths.get(where.id)!;
        const hydrated = hydratePath(found);
        return {
          ...hydrated,
          lessons: hydrated.lessons.filter((l) => l.archivedAt === null),
        };
      },
      findFirst: async ({
        where,
        orderBy,
      }: {
        where: Partial<StoredPath> & { scenario?: { archivedAt?: null } };
        orderBy?: { version?: 'desc'; createdAt?: 'desc' };
      }) => {
        const matched = Array.from(paths.values()).filter((p) => {
          const parentScenario = scenarios.get(p.scenarioId);
          return (
            (where.id === undefined || p.id === where.id) &&
            (where.scenarioId === undefined || p.scenarioId === where.scenarioId) &&
            (where.userId === undefined || p.userId === where.userId) &&
            (where.idempotencyKey === undefined ||
              p.idempotencyKey === where.idempotencyKey) &&
            (where.status === undefined || p.status === where.status) &&
            (where.scenario?.archivedAt === undefined ||
              parentScenario?.archivedAt === where.scenario.archivedAt)
          );
        });
        if (orderBy?.version === 'desc') {
          matched.sort((a, b) => b.version - a.version);
        }
        const first = matched[0];
        return first ? hydratePath(first) : null;
      },
    },
    learningModule: {
      create: async ({ data }: { data: Omit<StoredModule, 'id'> }) => {
        const record: StoredModule = { id: randomUUID(), ...data };
        modules.set(record.id, record);
        return record;
      },
    },
    lesson: {
      create: async ({
        data,
      }: {
        data: {
          pathId: string;
          moduleId: string | null;
          title: string;
          summary: string;
          previewExpressionsJson: unknown;
          sortOrder: number;
          communicationTask: {
            create: { goalDescription: string; successCriteria: string };
          };
        };
      }) => {
        const lesson: StoredLesson = {
          id: randomUUID(),
          pathId: data.pathId,
          moduleId: data.moduleId,
          title: data.title,
          summary: data.summary,
          previewExpressionsJson: data.previewExpressionsJson,
          sortOrder: data.sortOrder,
          archivedAt: null,
        };
        lessons.set(lesson.id, lesson);
        const task: StoredTask = {
          id: randomUUID(),
          lessonId: lesson.id,
          goalDescription: data.communicationTask.create.goalDescription,
          successCriteria: data.communicationTask.create.successCriteria,
        };
        tasks.set(task.id, task);
        return lesson;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredLesson>;
      }) => {
        const existing = lessons.get(where.id)!;
        const updated = { ...existing, ...data };
        lessons.set(where.id, updated);
        return updated;
      },
    },
    lessonMaterial: {
      create: async ({ data }: { data: Partial<StoredMaterial> }) => {
        const record: StoredMaterial = {
          id: randomUUID(),
          lessonId: data.lessonId!,
          userId: data.userId!,
          version: data.version ?? 1,
          idempotencyKey: data.idempotencyKey!,
          status: data.status ?? LessonMaterialStatus.pending,
          contentJson: data.contentJson ?? null,
          failureCode: data.failureCode ?? null,
          failureMessage: data.failureMessage ?? null,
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
        const updated = { ...existing, ...data };
        materials.set(where.id, updated);
        return updated;
      },
    },
    knowledgeItem: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: {
          userId_kind_normalizedText_usageSlot: {
            userId: string;
            kind: string;
            normalizedText: string;
            usageSlot: KnowledgeUsageSlot;
          };
        };
        create: Omit<StoredKnowledgeItem, 'id'>;
        update: Partial<StoredKnowledgeItem>;
      }) => {
        const key = where.userId_kind_normalizedText_usageSlot;
        const existing = Array.from(knowledgeItems.values()).find(
          (item) =>
            item.userId === key.userId &&
            item.normalizedText === key.normalizedText &&
            item.usageSlot === key.usageSlot,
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
    },
    lessonKnowledgeItem: {
      create: async ({
        data,
      }: {
        data: Omit<StoredLessonKnowledgeItem, 'id'>;
      }) => {
        const created: StoredLessonKnowledgeItem = { id: randomUUID(), ...data };
        lessonKnowledgeItems.set(created.id, created);
        return created;
      },
    },
  };

  return prisma;
}

const VALID_FOUR_LESSON_PLAN = JSON.stringify({
  scenarioTitle: '海外餐厅点餐',
  complexity: 'simple',
  assumptions: ['默认普通西餐厅就餐', '默认学习者为初级水平'],
  modules: [],
  lessons: [
    {
      moduleTempKey: null,
      title: '入座与询问菜单',
      summary: '说明人数并礼貌要菜单',
      sortOrder: 1,
      communicationTask: {
        goalDescription: '说明人数并要菜单',
        successCriteria: '表达清晰自然',
      },
      previewExpressions: ['A table for two, please.', 'Could we see the menu?'],
    },
    {
      moduleTempKey: null,
      title: '饮品与稍等片刻',
      summary: '点水并请服务员稍等',
      sortOrder: 2,
      communicationTask: {
        goalDescription: '点饮品并争取看菜单时间',
        successCriteria: '准确点水并礼貌请求稍等',
      },
      previewExpressions: ['Just tap water, please.', 'Could we have a few more minutes?'],
    },
    {
      moduleTempKey: null,
      title: '点主菜与忌口',
      summary: '点主菜并说明忌口偏好',
      sortOrder: 3,
      communicationTask: {
        goalDescription: '完成主菜点单',
        successCriteria: '清楚说明菜品和忌口',
      },
      previewExpressions: ['I will have the chicken salad.', 'No nuts, please.'],
    },
    {
      moduleTempKey: null,
      title: '结账与打包',
      summary: '请求账单和打包盒',
      sortOrder: 4,
      communicationTask: {
        goalDescription: '顺利完成结账',
        successCriteria: '自然表达买单与付款方式',
      },
      previewExpressions: ['Could we get the check, please?', 'Can I pay by card?'],
    },
  ],
});

describe('Scenario I1 Acceptance Criteria [auto]', () => {
  const userA = randomUUID();
  const userB = randomUUID();

  function setupHarness(llmImpl: jest.Mock) {
    const prisma = createInMemoryPrisma();
    const aiQuota = {
      assertAndConsume: jest.fn().mockResolvedValue(undefined),
    } as unknown as AiQuotaService;

    const queuedJobs: Array<{ pathId: string; jobId: string }> = [];
    const queue = {
      add: jest.fn(async (_name: string, payload: ScenarioPlanJobPayload, opts: { jobId: string }) => {
        queuedJobs.push({ pathId: payload.pathId, jobId: opts.jobId });
      }),
    } as unknown as Queue<ScenarioPlanJobPayload>;

    const llmClient: LlmClient = { completeJson: llmImpl };
    const generator = new ScenarioPlanGeneratorService(llmClient);
    const service = new ScenarioService(prisma as unknown as PrismaService, aiQuota, queue);
    const executor = new ScenarioPlanExecutorService(prisma as unknown as PrismaService, generator);

    return { prisma, aiQuota, queue, queuedJobs, service, executor };
  }

  it('AC1 & AC2: creates pending path, completes via worker, and deduplicates same idempotencyKey', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_FOUR_LESSON_PLAN,
      model: 'stub',
    });
    const { service, executor, queuedJobs } = setupHarness(llmMock);

    const first = await service.createScenario(userA, {
      rawInput: '餐厅点餐',
      presetCode: 'restaurant_ordering',
      idempotencyKey: 'idem-key-0001',
    });

    expect(first.status).toBe(LearningPathStatus.pending);
    expect(queuedJobs).toHaveLength(1);

    const duplicate = await service.createScenario(userA, {
      rawInput: '餐厅点餐',
      presetCode: 'restaurant_ordering',
      idempotencyKey: 'idem-key-0001',
    });
    expect(duplicate.pathId).toBe(first.pathId);
    expect(queuedJobs).toHaveLength(1);

    await executor.execute(first.pathId);
    expect(llmMock).toHaveBeenCalledTimes(1);

    const detail = await service.getScenarioDetail(userA, first.scenarioId);
    expect(detail.title).toBe('海外餐厅点餐');
    expect(detail.currentPath?.status).toBe(LearningPathStatus.succeeded);
    expect(detail.currentPath?.assumptions).toHaveLength(2);
    expect(detail.currentPath?.lessons).toHaveLength(4);
    expect(detail.currentPath?.lessons[0]?.communicationTask?.goalDescription).toBeTruthy();
  });

  it('AC3: rejects concurrent regenerate with 409 GENERATION_IN_PROGRESS when pending path exists', async () => {
    const llmMock = jest.fn();
    const { service } = setupHarness(llmMock);

    const created = await service.createScenario(userA, {
      rawInput: '酒店入住',
      idempotencyKey: 'idem-key-0002',
    });

    await expect(
      service.regeneratePath(userA, created.scenarioId, {
        userFeedback: '想要更难一点',
        idempotencyKey: 'idem-key-0003',
      }),
    ).rejects.toThrow(ConflictException);
    expect(llmMock).not.toHaveBeenCalled();
  });

  it('AC4: marks path failed with AI_INVALID_OUTPUT without dirty lessons, and recovers on retry', async () => {
    const llmMock = jest
      .fn()
      .mockResolvedValueOnce({ content: '{invalid', model: 'stub' })
      .mockResolvedValueOnce({ content: JSON.stringify({ lessons: [] }), model: 'stub' })
      .mockResolvedValueOnce({ content: VALID_FOUR_LESSON_PLAN, model: 'stub' });

    const { prisma, service, executor } = setupHarness(llmMock);

    const created = await service.createScenario(userA, {
      rawInput: '餐厅点餐',
      idempotencyKey: 'idem-key-0004',
    });
    await executor.execute(created.pathId);

    const failedDetail = await service.getScenarioDetail(userA, created.scenarioId);
    expect(failedDetail.currentPath?.status).toBe(LearningPathStatus.failed);
    expect(failedDetail.currentPath?.failureCode).toBe('AI_INVALID_OUTPUT');
    expect(prisma.lessons.size).toBe(0);

    const retried = await service.regeneratePath(userA, created.scenarioId, {
      idempotencyKey: 'idem-key-0005',
    });
    expect(retried.version).toBe(2);
    await executor.execute(retried.pathId);

    const recoveredDetail = await service.getScenarioDetail(userA, created.scenarioId);
    expect(recoveredDetail.currentPath?.status).toBe(LearningPathStatus.succeeded);
    expect(recoveredDetail.currentPath?.version).toBe(2);
    expect(recoveredDetail.currentPath?.lessons).toHaveLength(4);
  });

  it('AC5: enforces user isolation by returning 404 for another user on GET, regenerate, and PATCH', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_FOUR_LESSON_PLAN,
      model: 'stub',
    });
    const { service, executor } = setupHarness(llmMock);

    const created = await service.createScenario(userA, {
      rawInput: '餐厅点餐',
      idempotencyKey: 'idem-key-0006',
    });
    await executor.execute(created.pathId);

    await expect(service.getScenarioDetail(userB, created.scenarioId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.regeneratePath(userB, created.scenarioId, {
        idempotencyKey: 'idem-key-0007',
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.patchPath(userB, created.scenarioId, created.pathId, {
        lessons: [{ id: randomUUID(), title: 'hacked', sortOrder: 1 }],
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('AC6: reorders lessons and soft-archives removed lesson on PATCH', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_FOUR_LESSON_PLAN,
      model: 'stub',
    });
    const { prisma, service, executor } = setupHarness(llmMock);

    const created = await service.createScenario(userA, {
      rawInput: '餐厅点餐',
      idempotencyKey: 'idem-key-0008',
    });
    await executor.execute(created.pathId);

    const detail = await service.getScenarioDetail(userA, created.scenarioId);
    const [lesson0, lesson1, lesson2, lesson3] = detail.currentPath!.lessons;
    expect(lesson0 && lesson1 && lesson2 && lesson3).toBeTruthy();

    const updatedPath = await service.patchPath(userA, created.scenarioId, created.pathId, {
      lessons: [
        { id: lesson1!.id, title: lesson1!.title, sortOrder: 1 },
        { id: lesson0!.id, title: lesson0!.title, sortOrder: 2 },
        { id: lesson2!.id, title: lesson2!.title, sortOrder: 3, archived: true },
        { id: lesson3!.id, title: lesson3!.title, sortOrder: 4 },
      ],
    });

    expect(updatedPath.lessons).toHaveLength(3);
    expect(updatedPath.lessons[0]?.id).toBe(lesson1!.id);
    expect(updatedPath.lessons[1]?.id).toBe(lesson0!.id);

    const archivedLesson = prisma.lessons.get(lesson2!.id);
    expect(archivedLesson?.archivedAt).toBeInstanceOf(Date);
  });

  it('derives completedLessonCount, scenarioExamUnlocked, and scenarioExamPassed from exam passes', async () => {
    const llmMock = jest.fn().mockResolvedValue({
      content: VALID_FOUR_LESSON_PLAN,
      model: 'stub',
    });
    const { prisma, service, executor } = setupHarness(llmMock);

    const created = await service.createScenario(userA, {
      rawInput: '餐厅点餐',
      idempotencyKey: 'idem-key-0009',
    });
    await executor.execute(created.pathId);

    const detail = await service.getScenarioDetail(userA, created.scenarioId);
    const [lesson0, lesson1, lesson2, lesson3] = detail.currentPath!.lessons;

    // Legacy manual progress without passed lesson_exam counts as in_progress, NOT completed
    prisma.progresses.set(`${userA}:${lesson0!.id}`, LessonProgressStatus.completed);
    prisma.progresses.set(`${userA}:${lesson2!.id}`, LessonProgressStatus.in_progress);

    let list = await service.listScenarios(userA);
    expect(list[0]?.completedLessonCount).toBe(0);
    expect(list[0]?.scenarioExamPassed).toBe(false);

    // Pass lesson0 exam -> completedLessonCount becomes 1, scenario exam still locked
    prisma.passedLessonExams.add(`${userA}:${lesson0!.id}`);
    list = await service.listScenarios(userA);
    expect(list[0]?.lessonCount).toBe(4);
    expect(list[0]?.completedLessonCount).toBe(1);
    expect(list[0]?.nextLessonTitle).toBe(lesson2!.title);

    let updatedDetail = await service.getScenarioDetail(userA, created.scenarioId);
    expect(updatedDetail.currentPath?.passedLessonCount).toBe(1);
    expect(updatedDetail.currentPath?.scenarioExamUnlocked).toBe(false);
    expect(updatedDetail.currentPath?.lessons[0]?.lessonExamPassed).toBe(true);
    expect(updatedDetail.currentPath?.lessons[0]?.progressStatus).toBe(
      LessonProgressStatus.completed,
    );

    // Pass all remaining lessons -> scenario exam unlocks
    prisma.passedLessonExams.add(`${userA}:${lesson1!.id}`);
    prisma.passedLessonExams.add(`${userA}:${lesson2!.id}`);
    prisma.passedLessonExams.add(`${userA}:${lesson3!.id}`);
    updatedDetail = await service.getScenarioDetail(userA, created.scenarioId);
    expect(updatedDetail.currentPath?.passedLessonCount).toBe(4);
    expect(updatedDetail.currentPath?.scenarioExamUnlocked).toBe(true);
    expect(updatedDetail.currentPath?.scenarioExamPassed).toBe(false);

    // Pass scenario capstone exam -> scenarioExamPassed becomes true
    prisma.passedScenarioExams.set(`${userA}:${created.pathId}`, [
      AssistanceLevel.none,
    ]);
    updatedDetail = await service.getScenarioDetail(userA, created.scenarioId);
    expect(updatedDetail.currentPath?.scenarioExamPassed).toBe(true);
    expect(updatedDetail.currentPath?.scenarioExamBestAssistance).toBe(
      AssistanceLevel.none,
    );
    list = await service.listScenarios(userA);
    expect(list[0]?.scenarioExamPassed).toBe(true);
  });

  it('instantiates prebuilt preset bundle synchronously with materials and zero AI quota usage', async () => {
    const llmMock = jest.fn();
    const { prisma, aiQuota, queuedJobs, service } = setupHarness(llmMock);
    const restaurantPreset = SCENARIO_PRESETS.find(
      (p) => p.presetCode === 'restaurant_ordering',
    )!;

    const created = await service.createScenario(userA, {
      rawInput: restaurantPreset.defaultInput,
      presetCode: restaurantPreset.presetCode,
      idempotencyKey: 'idem-preset-0001',
    });

    expect(created.status).toBe(LearningPathStatus.succeeded);
    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(queuedJobs).toHaveLength(0);
    expect(llmMock).not.toHaveBeenCalled();

    const detail = await service.getScenarioDetail(userA, created.scenarioId);
    expect(detail.currentPath?.status).toBe(LearningPathStatus.succeeded);
    expect(detail.currentPath?.lessons).toHaveLength(4);
    expect(detail.currentPath?.lessons.every((l) => l.hasMaterial)).toBe(true);
    expect(prisma.materials.size).toBe(4);
    expect(prisma.knowledgeItems.size).toBeGreaterThanOrEqual(40);
    expect(prisma.lessonKnowledgeItems.size).toBeGreaterThanOrEqual(40);

    // Idempotent retry returns the exact same scenario without duplicating rows
    const duplicate = await service.createScenario(userA, {
      rawInput: restaurantPreset.defaultInput,
      presetCode: restaurantPreset.presetCode,
      idempotencyKey: 'idem-preset-0001',
    });
    expect(duplicate.scenarioId).toBe(created.scenarioId);
    expect(prisma.materials.size).toBe(4);

    // User can still regenerate to customize with AI
    const regenerated = await service.regeneratePath(userA, created.scenarioId, {
      userFeedback: '改成商务晚宴中级难度',
      idempotencyKey: 'idem-preset-regen-0001',
    });
    expect(regenerated.version).toBe(2);
    expect(regenerated.status).toBe(LearningPathStatus.pending);
    expect(queuedJobs).toHaveLength(1);
    expect(aiQuota.assertAndConsume).toHaveBeenCalledTimes(1);
  });

  it('soft-deletes scenario, hides it from queries, enforces user isolation, and preserves KnowledgeItems', async () => {
    const llmMock = jest.fn();
    const { prisma, service } = setupHarness(llmMock);
    const preset = SCENARIO_PRESETS.find((p) => p.presetCode === 'hotel_checkin')!;

    const created = await service.createScenario(userA, {
      rawInput: preset.defaultInput,
      presetCode: preset.presetCode,
      idempotencyKey: 'idem-delete-0001',
    });

    const knowledgeCountBefore = prisma.knowledgeItems.size;
    expect(knowledgeCountBefore).toBeGreaterThanOrEqual(40);

    // Another user cannot delete userA's scenario
    await expect(service.deleteScenario(userB, created.scenarioId)).rejects.toThrow(
      NotFoundException,
    );
    expect(await service.listScenarios(userA)).toHaveLength(1);

    // Owner deletes scenario
    await service.deleteScenario(userA, created.scenarioId);

    expect(prisma.scenarios.get(created.scenarioId)?.archivedAt).toBeInstanceOf(Date);
    expect(await service.listScenarios(userA)).toHaveLength(0);
    expect(prisma.knowledgeItems.size).toBe(knowledgeCountBefore);

    // Subsequent detail/regenerate/patch/delete all return 404
    await expect(
      service.getScenarioDetail(userA, created.scenarioId),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.regeneratePath(userA, created.scenarioId, {
        idempotencyKey: 'idem-delete-regen-0001',
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.patchPath(userA, created.scenarioId, created.pathId, {
        lessons: [{ id: randomUUID(), title: 'test', sortOrder: 1 }],
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.deleteScenario(userA, created.scenarioId),
    ).rejects.toThrow(NotFoundException);
  });
});
