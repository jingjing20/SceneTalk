import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationSessionMode,
  ConversationSessionStatus,
  EvidenceOutcome,
  EvidenceSourceType,
  LearningPathStatus,
  LessonMaterialStatus,
  LessonProgressStatus,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  hydrateAndSaveLessonMaterial,
} from '../learning/lesson-material.persistence';
import {
  deriveTaskMastery,
  TaskMasteryStatus,
} from '../review/mastery-rules';
import {
  createScenarioSchema,
  patchPathSchema,
  regeneratePathSchema,
} from './scenario.dto';
import {
  SCENARIO_PLAN_QUEUE,
  ScenarioPlanJobPayload,
} from './scenario-plan.queue';
import {
  findPresetBundleByCode,
  findPresetByCode,
  isDefaultPresetInput,
  SCENARIO_PRESETS,
  ScenarioPreset,
  ScenarioPresetBundle,
} from './scenario-presets';

const uuidSchema = z.string().uuid();

export interface ScenarioListItem {
  id: string;
  title: string;
  presetCode: string | null;
  latestPathStatus: LearningPathStatus | null;
  lessonCount: number;
  completedLessonCount: number;
  scenarioExamPassed: boolean;
  nextLessonTitle: string | null;
  updatedAt: string;
}

export interface CreateScenarioResult {
  scenarioId: string;
  pathId: string;
  status: LearningPathStatus;
}

export interface RegeneratePathResult {
  pathId: string;
  version: number;
  status: LearningPathStatus;
}

export interface LearningPathDetail {
  id: string;
  version: number;
  status: LearningPathStatus;
  assumptions: string[];
  failureCode: string | null;
  failureMessage: string | null;
  passedLessonCount: number;
  totalLessonCount: number;
  scenarioExamUnlocked: boolean;
  scenarioExamPassed: boolean;
  scenarioExamBestAssistance: AssistanceLevel | null;
  modules: Array<{
    id: string;
    title: string;
    sortOrder: number;
  }>;
  lessons: Array<{
    id: string;
    moduleId: string | null;
    title: string;
    summary: string;
    sortOrder: number;
    previewExpressions: string[];
    progressStatus: LessonProgressStatus;
    lessonExamPassed: boolean;
    hasMaterial: boolean;
    taskMastery: TaskMasteryStatus;
    communicationTask: {
      id: string;
      goalDescription: string;
      successCriteria: string;
    } | null;
  }>;
}

export interface ScenarioDetailResponse {
  id: string;
  title: string;
  rawInput: string;
  presetCode: string | null;
  currentPath: LearningPathDetail | null;
}

@Injectable()
export class ScenarioService {
  private readonly logger = new Logger(ScenarioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    @InjectQueue(SCENARIO_PLAN_QUEUE)
    private readonly planQueue: Queue<ScenarioPlanJobPayload>,
  ) {}

  listPresets(): readonly ScenarioPreset[] {
    return SCENARIO_PRESETS;
  }

  async listScenarios(userId: string): Promise<ScenarioListItem[]> {
    const scenarios = await this.prisma.scenario.findMany({
      where: { userId, archivedAt: null },
      orderBy: { updatedAt: 'desc' },
      include: {
        paths: {
          orderBy: { version: 'desc' },
          take: 1,
          include: {
            conversationSessions: {
              where: {
                userId,
                mode: ConversationSessionMode.scenario_exam,
                status: ConversationSessionStatus.completed,
                passed: true,
              },
              take: 1,
              select: { id: true },
            },
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                title: true,
                progress: {
                  where: { userId },
                  take: 1,
                  select: { status: true },
                },
                conversationSessions: {
                  where: {
                    userId,
                    mode: {
                      in: [
                        ConversationSessionMode.practice,
                        ConversationSessionMode.lesson_exam,
                      ],
                    },
                  },
                  select: {
                    mode: true,
                    status: true,
                    passed: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return scenarios.map((scenario) => {
      const latestPath = scenario.paths[0];
      const lessons = latestPath?.lessons ?? [];
      const lessonCount = lessons.length;
      const derivedLessons = lessons.map((lesson) => ({
        title: lesson.title,
        status: this.deriveLessonProgressStatus(
          lesson.progress,
          lesson.conversationSessions,
        ),
      }));
      const completedLessonCount = derivedLessons.filter(
        (lesson) => lesson.status === LessonProgressStatus.completed,
      ).length;
      const scenarioExamPassed =
        (latestPath?.conversationSessions?.length ?? 0) > 0;

      let nextLessonTitle: string | null = null;
      if (latestPath?.status === LearningPathStatus.succeeded && lessonCount > 0) {
        const inProgressLesson = derivedLessons.find(
          (lesson) => lesson.status === LessonProgressStatus.in_progress,
        );
        const firstUnfinishedLesson = derivedLessons.find(
          (lesson) => lesson.status !== LessonProgressStatus.completed,
        );
        nextLessonTitle = (inProgressLesson ?? firstUnfinishedLesson)?.title ?? null;
      }

      return {
        id: scenario.id,
        title: scenario.title,
        presetCode: scenario.presetCode ?? null,
        latestPathStatus: latestPath?.status ?? null,
        lessonCount,
        completedLessonCount,
        scenarioExamPassed,
        nextLessonTitle,
        updatedAt: scenario.updatedAt.toISOString(),
      };
    });
  }

  async createScenario(userId: string, body: unknown): Promise<CreateScenarioResult> {
    const parsed = createScenarioSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const { rawInput, presetCode, idempotencyKey } = parsed.data;

    const existingPath = await this.prisma.learningPath.findFirst({
      where: { userId, idempotencyKey },
      orderBy: { createdAt: 'desc' },
    });
    if (existingPath) {
      return {
        scenarioId: existingPath.scenarioId,
        pathId: existingPath.id,
        status: existingPath.status,
      };
    }

    const presetBundle = findPresetBundleByCode(presetCode);
    if (presetBundle && isDefaultPresetInput(presetBundle, rawInput)) {
      return this.instantiatePrebuiltPreset(
        userId,
        presetBundle,
        rawInput,
        idempotencyKey,
      );
    }

    await this.aiQuota.assertAndConsume();

    const preset = findPresetByCode(presetCode);
    const provisionalTitle = preset?.title ?? this.deriveProvisionalTitle(rawInput);

    const created = await this.prisma.$transaction(async (tx) => {
      const scenario = await tx.scenario.create({
        data: {
          userId,
          title: provisionalTitle,
          rawInput,
          presetCode: preset?.presetCode ?? null,
        },
      });

      const path = await tx.learningPath.create({
        data: {
          scenarioId: scenario.id,
          userId,
          version: 1,
          idempotencyKey,
          status: LearningPathStatus.pending,
        },
      });

      return { scenarioId: scenario.id, pathId: path.id, status: path.status };
    });

    await this.enqueuePlanJob(created.pathId);
    return created;
  }

  private async instantiatePrebuiltPreset(
    userId: string,
    bundle: ScenarioPresetBundle,
    rawInput: string,
    idempotencyKey: string,
  ): Promise<CreateScenarioResult> {
    return this.prisma.$transaction(async (tx) => {
      const scenario = await tx.scenario.create({
        data: {
          userId,
          title: bundle.scenarioTitle,
          rawInput,
          presetCode: bundle.presetCode,
        },
      });

      const path = await tx.learningPath.create({
        data: {
          scenarioId: scenario.id,
          userId,
          version: 1,
          idempotencyKey,
          status: LearningPathStatus.succeeded,
          assumptionsJson: bundle.assumptions,
        },
      });

      for (const lessonSpec of bundle.lessons) {
        const lesson = await tx.lesson.create({
          data: {
            pathId: path.id,
            moduleId: null,
            title: lessonSpec.title,
            summary: lessonSpec.summary,
            previewExpressionsJson: lessonSpec.previewExpressions,
            sortOrder: lessonSpec.sortOrder,
            communicationTask: {
              create: {
                goalDescription: lessonSpec.communicationTask.goalDescription,
                successCriteria: lessonSpec.communicationTask.successCriteria,
              },
            },
          },
        });

        const material = await tx.lessonMaterial.create({
          data: {
            lessonId: lesson.id,
            userId,
            version: 1,
            idempotencyKey: `preset:${bundle.presetCode}:lesson-${lessonSpec.sortOrder}`,
            status: LessonMaterialStatus.pending,
          },
        });

        await hydrateAndSaveLessonMaterial(tx, {
          userId,
          lessonId: lesson.id,
          materialId: material.id,
          generated: lessonSpec.material,
        });
      }

      return {
        scenarioId: scenario.id,
        pathId: path.id,
        status: LearningPathStatus.succeeded,
      };
    });
  }

  async getScenarioDetail(
    userId: string,
    scenarioId: string,
  ): Promise<ScenarioDetailResponse> {
    this.assertUuidOrNotFound(scenarioId);

    const scenario = await this.prisma.scenario.findFirst({
      where: { id: scenarioId, userId, archivedAt: null },
      include: {
        paths: {
          orderBy: { version: 'desc' },
          take: 1,
          include: {
            conversationSessions: {
              where: {
                userId,
                mode: ConversationSessionMode.scenario_exam,
                status: ConversationSessionStatus.completed,
                passed: true,
              },
              select: { highestAssistanceLevel: true },
            },
            modules: {
              orderBy: { sortOrder: 'asc' },
            },
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              include: {
                communicationTask: {
                  include: {
                    evidenceRecords: {
                      where: {
                        userId,
                        sourceType: EvidenceSourceType.conversation,
                      },
                      select: {
                        outcome: true,
                        assistanceLevel: true,
                      },
                    },
                  },
                },
                progress: {
                  where: { userId },
                  take: 1,
                  select: { status: true },
                },
                conversationSessions: {
                  where: {
                    userId,
                    mode: {
                      in: [
                        ConversationSessionMode.practice,
                        ConversationSessionMode.lesson_exam,
                      ],
                    },
                  },
                  select: {
                    mode: true,
                    status: true,
                    passed: true,
                  },
                },
                materials: {
                  where: { status: LessonMaterialStatus.succeeded },
                  take: 1,
                  select: { status: true },
                },
              },
            },
          },
        },
      },
    });

    if (!scenario) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Scenario not found',
      });
    }

    const latestPath = scenario.paths[0] ?? null;
    return {
      id: scenario.id,
      title: scenario.title,
      rawInput: scenario.rawInput,
      presetCode: scenario.presetCode,
      currentPath: latestPath ? this.mapPathDetail(latestPath) : null,
    };
  }

  async regeneratePath(
    userId: string,
    scenarioId: string,
    body: unknown,
  ): Promise<RegeneratePathResult> {
    this.assertUuidOrNotFound(scenarioId);

    const parsed = regeneratePathSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const scenario = await this.prisma.scenario.findFirst({
      where: { id: scenarioId, userId, archivedAt: null },
    });
    if (!scenario) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Scenario not found',
      });
    }

    const { userFeedback, idempotencyKey } = parsed.data;

    const existing = await this.prisma.learningPath.findUnique({
      where: {
        userId_scenarioId_idempotencyKey: {
          userId,
          scenarioId,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      return {
        pathId: existing.id,
        version: existing.version,
        status: existing.status,
      };
    }

    const pendingPath = await this.prisma.learningPath.findFirst({
      where: {
        scenarioId,
        userId,
        status: LearningPathStatus.pending,
      },
    });
    if (pendingPath) {
      throw new ConflictException({
        code: 'GENERATION_IN_PROGRESS',
        message: 'A learning path is already being generated for this scenario',
      });
    }

    await this.aiQuota.assertAndConsume();

    const created = await this.prisma.$transaction(async (tx) => {
      const concurrentPending = await tx.learningPath.findFirst({
        where: { scenarioId, userId, status: LearningPathStatus.pending },
      });
      if (concurrentPending) {
        throw new ConflictException({
          code: 'GENERATION_IN_PROGRESS',
          message: 'A learning path is already being generated for this scenario',
        });
      }

      const latest = await tx.learningPath.findFirst({
        where: { scenarioId, userId },
        orderBy: { version: 'desc' },
      });

      const nextVersion = (latest?.version ?? 0) + 1;
      const path = await tx.learningPath.create({
        data: {
          scenarioId,
          userId,
          version: nextVersion,
          idempotencyKey,
          status: LearningPathStatus.pending,
          userFeedback: userFeedback && userFeedback.length > 0 ? userFeedback : null,
        },
      });

      await tx.scenario.update({
        where: { id: scenarioId },
        data: { updatedAt: new Date() },
      });

      return {
        pathId: path.id,
        version: path.version,
        status: path.status,
      };
    });

    await this.enqueuePlanJob(created.pathId);
    return created;
  }

  async patchPath(
    userId: string,
    scenarioId: string,
    pathId: string,
    body: unknown,
  ): Promise<LearningPathDetail> {
    this.assertUuidOrNotFound(scenarioId);
    this.assertUuidOrNotFound(pathId);

    const parsed = patchPathSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const pathRecord = await this.prisma.learningPath.findFirst({
      where: { id: pathId, scenarioId, userId, scenario: { archivedAt: null } },
      include: { lessons: true },
    });
    if (!pathRecord) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Learning path not found',
      });
    }

    if (pathRecord.status !== LearningPathStatus.succeeded) {
      throw new ConflictException({
        code: 'PATH_NOT_READY',
        message: 'Only succeeded learning paths can be edited',
      });
    }

    const existingLessonIds = new Set(pathRecord.lessons.map((l) => l.id));
    for (const update of parsed.data.lessons) {
      if (!existingLessonIds.has(update.id)) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: `Lesson ${update.id} does not belong to this path`,
        });
      }
    }

    const updateMap = new Map(parsed.data.lessons.map((u) => [u.id, u]));
    const remainingVisible = pathRecord.lessons.filter((lesson) => {
      const update = updateMap.get(lesson.id);
      if (update?.archived === true) {
        return false;
      }
      if (update?.archived === false) {
        return true;
      }
      return lesson.archivedAt === null;
    });

    if (remainingVisible.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'At least one visible lesson must remain in the learning path',
      });
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const update of parsed.data.lessons) {
        await tx.lesson.update({
          where: { id: update.id },
          data: {
            title: update.title,
            sortOrder: update.sortOrder,
            ...(update.archived === true
              ? { archivedAt: now }
              : update.archived === false
                ? { archivedAt: null }
                : {}),
          },
        });
      }

      await tx.scenario.update({
        where: { id: scenarioId },
        data: { updatedAt: now },
      });
    });

    const refreshed = await this.prisma.learningPath.findUniqueOrThrow({
      where: { id: pathId },
      include: {
        conversationSessions: {
          where: {
            userId,
            mode: ConversationSessionMode.scenario_exam,
            status: ConversationSessionStatus.completed,
            passed: true,
          },
          select: { highestAssistanceLevel: true },
        },
        modules: { orderBy: { sortOrder: 'asc' } },
        lessons: {
          where: { archivedAt: null },
          orderBy: { sortOrder: 'asc' },
          include: {
            communicationTask: {
              include: {
                evidenceRecords: {
                  where: {
                    userId,
                    sourceType: EvidenceSourceType.conversation,
                  },
                  select: {
                    outcome: true,
                    assistanceLevel: true,
                  },
                },
              },
            },
            progress: {
              where: { userId },
              take: 1,
              select: { status: true },
            },
            conversationSessions: {
              where: {
                userId,
                mode: {
                  in: [
                    ConversationSessionMode.practice,
                    ConversationSessionMode.lesson_exam,
                  ],
                },
              },
              select: {
                mode: true,
                status: true,
                passed: true,
              },
            },
            materials: {
              where: { status: LessonMaterialStatus.succeeded },
              take: 1,
              select: { status: true },
            },
          },
        },
      },
    });

    return this.mapPathDetail(refreshed);
  }

  async deleteScenario(userId: string, scenarioId: string): Promise<void> {
    this.assertUuidOrNotFound(scenarioId);

    const scenario = await this.prisma.scenario.findFirst({
      where: { id: scenarioId, userId, archivedAt: null },
      select: { id: true },
    });
    if (!scenario) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Scenario not found',
      });
    }

    await this.prisma.scenario.update({
      where: { id: scenario.id },
      data: { archivedAt: new Date() },
    });

    this.logger.log(`Scenario archived: scenarioId=${scenario.id} userId=${userId}`);
  }

  private async enqueuePlanJob(pathId: string): Promise<void> {
    try {
      await this.planQueue.add(
        'generate-plan',
        { pathId },
        {
          jobId: pathId,
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    } catch (error) {
      await this.prisma.learningPath.update({
        where: { id: pathId },
        data: {
          status: LearningPathStatus.failed,
          failureCode: 'QUEUE_ENQUEUE_FAILED',
          failureMessage: '任务入队失败，请稍后重试',
        },
      });
      throw error;
    }
  }

  private assertUuidOrNotFound(id: string): void {
    if (!uuidSchema.safeParse(id).success) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Resource not found',
      });
    }
  }

  private deriveProvisionalTitle(rawInput: string): string {
    const cleaned = rawInput.replace(/\s+/g, ' ').trim();
    return cleaned.length > 24 ? `${cleaned.slice(0, 24)}...` : cleaned;
  }

  private deriveLessonProgressStatus(
    progress?: Array<{ status: LessonProgressStatus }>,
    sessions?: Array<{
      mode: ConversationSessionMode;
      status: ConversationSessionStatus;
      passed: boolean | null;
    }>,
  ): LessonProgressStatus {
    const lessonSessions = sessions ?? [];
    const passedExam = lessonSessions.some(
      (s) =>
        s.mode === ConversationSessionMode.lesson_exam &&
        s.status === ConversationSessionStatus.completed &&
        s.passed === true,
    );
    if (passedExam) {
      return LessonProgressStatus.completed;
    }
    const rawProgress = progress?.[0]?.status;
    if (
      lessonSessions.length > 0 ||
      (rawProgress !== undefined && rawProgress !== LessonProgressStatus.not_started)
    ) {
      return LessonProgressStatus.in_progress;
    }
    return LessonProgressStatus.not_started;
  }

  private mapPathDetail(pathRecord: {
    id: string;
    version: number;
    status: LearningPathStatus;
    assumptionsJson: unknown;
    failureCode: string | null;
    failureMessage: string | null;
    conversationSessions?: Array<{ highestAssistanceLevel: AssistanceLevel }>;
    modules: Array<{ id: string; title: string; sortOrder: number }>;
    lessons: Array<{
      id: string;
      moduleId: string | null;
      title: string;
      summary: string;
      sortOrder: number;
      previewExpressionsJson: unknown;
      progress?: Array<{ status: LessonProgressStatus }>;
      conversationSessions?: Array<{
        mode: ConversationSessionMode;
        status: ConversationSessionStatus;
        passed: boolean | null;
      }>;
      materials?: Array<{ status: LessonMaterialStatus }>;
      communicationTask: {
        id: string;
        goalDescription: string;
        successCriteria: string;
        evidenceRecords?: Array<{
          outcome: EvidenceOutcome;
          assistanceLevel: AssistanceLevel;
        }>;
      } | null;
    }>;
  }): LearningPathDetail {
    const assumptions = Array.isArray(pathRecord.assumptionsJson)
      ? pathRecord.assumptionsJson.filter((item): item is string => typeof item === 'string')
      : [];

    const mappedLessons = pathRecord.lessons.map((lesson) => {
      const progressStatus = this.deriveLessonProgressStatus(
        lesson.progress,
        lesson.conversationSessions,
      );
      return {
        id: lesson.id,
        moduleId: lesson.moduleId,
        title: lesson.title,
        summary: lesson.summary,
        sortOrder: lesson.sortOrder,
        previewExpressions: Array.isArray(lesson.previewExpressionsJson)
          ? lesson.previewExpressionsJson.filter(
              (item): item is string => typeof item === 'string',
            )
          : [],
        progressStatus,
        lessonExamPassed: progressStatus === LessonProgressStatus.completed,
        hasMaterial: (lesson.materials?.length ?? 0) > 0,
        taskMastery: lesson.communicationTask
          ? deriveTaskMastery(lesson.communicationTask.evidenceRecords ?? [])
          : 'not_practiced',
        communicationTask: lesson.communicationTask
          ? {
              id: lesson.communicationTask.id,
              goalDescription: lesson.communicationTask.goalDescription,
              successCriteria: lesson.communicationTask.successCriteria,
            }
          : null,
      };
    });

    const totalLessonCount = mappedLessons.length;
    const passedLessonCount = mappedLessons.filter(
      (lesson) => lesson.lessonExamPassed,
    ).length;
    const passedScenarioExams = pathRecord.conversationSessions ?? [];
    const scenarioExamPassed = passedScenarioExams.length > 0;
    const scenarioExamBestAssistance: AssistanceLevel | null = !scenarioExamPassed
      ? null
      : passedScenarioExams.some(
            (s) => s.highestAssistanceLevel === AssistanceLevel.none,
          )
        ? AssistanceLevel.none
        : AssistanceLevel.hint;

    return {
      id: pathRecord.id,
      version: pathRecord.version,
      status: pathRecord.status,
      assumptions,
      failureCode: pathRecord.failureCode,
      failureMessage: pathRecord.failureMessage,
      passedLessonCount,
      totalLessonCount,
      scenarioExamUnlocked:
        pathRecord.status === LearningPathStatus.succeeded &&
        totalLessonCount > 0 &&
        passedLessonCount === totalLessonCount,
      scenarioExamPassed,
      scenarioExamBestAssistance,
      modules: pathRecord.modules.map((mod) => ({
        id: mod.id,
        title: mod.title,
        sortOrder: mod.sortOrder,
      })),
      lessons: mappedLessons,
    };
  }
}
