import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  LearningPathStatus,
  LessonMaterialStatus,
  Prisma,
} from '@prisma/client';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import { runWithTraceContext } from '../../infra/observability/langfuse';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  createScenarioExamSchema,
  EXAM_MAX_HINTS,
} from './conversation.dto';
import {
  assertUuidOrNotFound,
  buildScenarioTasks,
  computeScenarioExamMaxTurns,
  extractScenarioExpressions,
  extractScenarioListeningIntents,
  mapConversationAiError,
  mapConversationSession,
} from './conversation.helpers';
import {
  LatestScenarioExamResponse,
  ScenarioExamTaskDto,
  StartConversationResult,
} from './conversation.types';

@Injectable()
export class ScenarioExamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly coach: ConversationCoachService,
  ) {}

  async getLatestScenarioExam(
    userId: string,
    scenarioId: string,
  ): Promise<LatestScenarioExamResponse> {
    assertUuidOrNotFound(scenarioId);

    const scenario = await this.prisma.scenario.findFirst({
      where: { id: scenarioId, userId, archivedAt: null },
      include: {
        paths: {
          orderBy: { version: 'desc' },
          take: 1,
          include: {
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              include: {
                communicationTask: true,
                conversationSessions: {
                  where: {
                    userId,
                    mode: ConversationSessionMode.lesson_exam,
                    status: ConversationSessionStatus.completed,
                    passed: true,
                  },
                  take: 1,
                  select: { id: true, passed: true },
                },
              },
            },
            conversationSessions: {
              where: {
                userId,
                mode: ConversationSessionMode.scenario_exam,
                status: {
                  in: [
                    ConversationSessionStatus.active,
                    ConversationSessionStatus.completed,
                  ],
                },
              },
              orderBy: { createdAt: 'desc' },
              include: {
                turns: { orderBy: { turnIndex: 'asc' } },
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
    const lessons = latestPath?.lessons ?? [];
    const tasks: ScenarioExamTaskDto[] = lessons.map((lesson) => ({
      lessonId: lesson.id,
      title: lesson.title,
      goalDescription:
        lesson.communicationTask?.goalDescription ?? lesson.summary,
      successCriteria:
        lesson.communicationTask?.successCriteria ?? lesson.summary,
      lessonExamPassed: (lesson.conversationSessions?.length ?? 0) > 0,
    }));

    const totalLessonCount = tasks.length;
    const passedLessonCount = tasks.filter((t) => t.lessonExamPassed).length;
    const unlocked =
      latestPath?.status === LearningPathStatus.succeeded &&
      totalLessonCount > 0 &&
      passedLessonCount === totalLessonCount;

    const examSessions = latestPath?.conversationSessions ?? [];
    const latestSession = examSessions[0] ?? null;
    const examPassed = examSessions.some(
      (s) =>
        s.status === ConversationSessionStatus.completed && s.passed === true,
    );

    return {
      scenario: {
        id: scenario.id,
        title: scenario.title,
        unlocked,
        passedLessonCount,
        totalLessonCount,
        examPassed,
        tasks,
      },
      session: latestSession ? mapConversationSession(latestSession) : null,
    };
  }

  async startScenarioExam(
    userId: string,
    scenarioId: string,
    body: unknown,
  ): Promise<StartConversationResult> {
    assertUuidOrNotFound(scenarioId);

    const parsed = createScenarioExamSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const { idempotencyKey, forceNew } = parsed.data;

    const existingByIdem = await this.prisma.conversationSession.findUnique({
      where: {
        userId_scenarioId_mode_idempotencyKey: {
          userId,
          scenarioId,
          mode: ConversationSessionMode.scenario_exam,
          idempotencyKey,
        },
      },
      include: {
        turns: { orderBy: { turnIndex: 'asc' } },
      },
    });
    if (existingByIdem) {
      return { session: mapConversationSession(existingByIdem), created: false };
    }

    const scenario = await this.prisma.scenario.findFirst({
      where: { id: scenarioId, userId, archivedAt: null },
      include: {
        user: { include: { profile: true } },
        paths: {
          orderBy: { version: 'desc' },
          take: 1,
          include: {
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              include: {
                communicationTask: true,
                conversationSessions: {
                  where: {
                    userId,
                    mode: ConversationSessionMode.lesson_exam,
                    status: ConversationSessionStatus.completed,
                    passed: true,
                  },
                  take: 1,
                  select: { id: true, passed: true },
                },
                materials: {
                  where: { status: LessonMaterialStatus.succeeded },
                  orderBy: { version: 'desc' },
                  take: 1,
                  include: {
                    knowledgeLinks: {
                      orderBy: { sortOrder: 'asc' },
                      include: { knowledgeItem: true },
                    },
                  },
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
    const activeLessons = latestPath?.lessons ?? [];
    if (
      !latestPath ||
      latestPath.status !== LearningPathStatus.succeeded ||
      activeLessons.length === 0
    ) {
      throw new ConflictException({
        code: 'SCENARIO_EXAM_LOCKED',
        message: '学习路径尚未就绪，暂无法开启场景综合大考',
      });
    }

    const passedLessonCount = activeLessons.filter(
      (lesson) => (lesson.conversationSessions?.length ?? 0) > 0,
    ).length;
    if (passedLessonCount < activeLessons.length) {
      throw new ConflictException({
        code: 'SCENARIO_EXAM_LOCKED',
        message: `需先通过全部 ${activeLessons.length} 节小节通关考（当前已通关 ${passedLessonCount} 节）才能解锁场景综合大考`,
      });
    }

    if (!forceNew) {
      const existingActive = await this.prisma.conversationSession.findFirst({
        where: {
          userId,
          scenarioId,
          learningPathId: latestPath.id,
          mode: ConversationSessionMode.scenario_exam,
          status: ConversationSessionStatus.active,
        },
        orderBy: { createdAt: 'desc' },
        include: {
          turns: { orderBy: { turnIndex: 'asc' } },
        },
      });
      if (existingActive) {
        return { session: mapConversationSession(existingActive), created: false };
      }
    }

    const scenarioTasks = buildScenarioTasks(activeLessons);
    const expressions = extractScenarioExpressions(activeLessons);
    const listeningIntents = extractScenarioListeningIntents(activeLessons, 2);
    const maxTurns = computeScenarioExamMaxTurns(activeLessons.length);

    await this.aiQuota.assertAndConsume();

    let opening;
    try {
      opening = await runWithTraceContext(
        {
          userId,
          metadata: { scenarioId: scenario.id, mode: 'scenario_exam' },
        },
        () =>
          this.coach.generateOpening({
            mode: 'scenario_exam',
            selfAssessedLevel:
              scenario.user.profile?.selfAssessedLevel ?? 'beginner',
            scenarioTitle: scenario.title,
            lessonTitle: `${scenario.title} · 场景综合大考`,
            lessonSummary: `连续完成本场景全部 ${activeLessons.length} 个核心沟通环节`,
            goalDescription: scenarioTasks
              .map((t, i) => `${i + 1}. ${t.goalDescription}`)
              .join('；'),
            successCriteria: scenarioTasks
              .map((t, i) => `${i + 1}. ${t.successCriteria}`)
              .join('；'),
            expressions,
            listeningIntents,
            scenarioTasks,
          }),
      );
    } catch (error) {
      throw mapConversationAiError(error);
    }

    const createdSession = await this.prisma.$transaction(async (tx) => {
      if (forceNew) {
        await tx.conversationSession.updateMany({
          where: {
            userId,
            scenarioId,
            learningPathId: latestPath.id,
            mode: ConversationSessionMode.scenario_exam,
            status: ConversationSessionStatus.active,
          },
          data: {
            status: ConversationSessionStatus.abandoned,
          },
        });
      }

      return tx.conversationSession.create({
        data: {
          userId,
          mode: ConversationSessionMode.scenario_exam,
          scenarioId: scenario.id,
          learningPathId: latestPath.id,
          lessonId: null,
          communicationTaskId: null,
          idempotencyKey,
          status: ConversationSessionStatus.active,
          partnerRole: opening.partnerRole,
          sceneContextZh: opening.sceneContextZh,
          maxTurns,
          turnCount: 0,
          hintCount: 0,
          maxHints: EXAM_MAX_HINTS,
          highestAssistanceLevel: AssistanceLevel.none,
          turns: {
            create: {
              turnIndex: 0,
              speaker: ConversationSpeaker.assistant,
              textEn: opening.openingLineEn,
              translationZh: opening.openingTranslationZh,
              coachHintJson:
                opening.nextTurnAssist as unknown as Prisma.InputJsonValue,
            },
          },
        },
        include: {
          turns: { orderBy: { turnIndex: 'asc' } },
        },
      });
    });

    return { session: mapConversationSession(createdSession), created: true };
  }
}
