import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationInputMode,
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  LearningPathStatus,
  LessonMaterialStatus,
  LessonProgressStatus,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';
import {
  AiInvalidOutputError,
  AiTimeoutError,
  SttEmptyTranscriptError,
  SttProviderError,
  SttTimeoutError,
} from '../../ai/ai-errors';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import {
  ConversationExpressionContext,
  ScenarioExamTaskContext,
} from '../../ai/conversation.prompt';
import {
  ConversationChecklistItem,
  ConversationMode,
  NextTurnAssist,
} from '../../ai/conversation.schema';
import { STT_CLIENT_TOKEN, SttClient } from '../../ai/stt-client.interface';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import {
  createConversationSchema,
  createScenarioExamSchema,
  DEFAULT_MAX_TURNS,
  EXAM_MAX_HINTS,
  finishConversationSchema,
  isSupportedAudioFile,
  lessonConversationModeSchema,
  MAX_AUDIO_BYTES,
  SCENARIO_EXAM_MAX_TURNS,
  SCENARIO_EXAM_MIN_TURNS,
  submitTurnSchema,
  UploadedAudioFile,
} from './conversation.dto';

const uuidSchema = z.string().uuid();

const ASSISTANCE_RANK: Record<AssistanceLevel, number> = {
  none: 0,
  hint: 1,
  full_reference: 2,
};

export interface ConversationCorrectionDto {
  category: ErrorCategory;
  originalSegment: string;
  suggestedSegment: string;
  reasonZh: string;
  knowledgeItemId: string | null;
}

export interface ConversationChecklistItemDto {
  label: string;
  lessonId: string | null;
  passed: boolean;
  evidenceZh: string;
}

export interface ConversationSummaryFeedbackDto {
  outcome: EvidenceOutcome;
  overallFeedback: string;
  strengths: string[];
  checklist: ConversationChecklistItemDto[];
  demonstratedKnowledgeItemIds: string[];
  corrections: ConversationCorrectionDto[];
}

export interface ConversationTurnDto {
  id: string;
  turnIndex: number;
  speaker: ConversationSpeaker;
  textEn: string;
  translationZh: string | null;
  inputMode: ConversationInputMode | null;
  assistanceLevel: AssistanceLevel | null;
  coachHint: NextTurnAssist | null;
  createdAt: string;
}

export interface ConversationSessionDto {
  id: string;
  mode: ConversationSessionMode;
  status: ConversationSessionStatus;
  partnerRole: string;
  sceneContextZh: string;
  maxTurns: number;
  turnCount: number;
  hintCount: number;
  maxHints: number | null;
  passed: boolean | null;
  highestAssistanceLevel: AssistanceLevel;
  evidenceId: string | null;
  summaryFeedback: ConversationSummaryFeedbackDto | null;
  startedAt: string;
  completedAt: string | null;
  turns: ConversationTurnDto[];
}

export interface LatestConversationResponse {
  lesson: {
    id: string;
    scenarioId: string | null;
    title: string;
    nextLessonId: string | null;
    lessonExamPassed: boolean;
    communicationTask: {
      id: string;
      goalDescription: string;
      successCriteria: string;
    } | null;
  };
  session: ConversationSessionDto | null;
}

export interface ScenarioExamTaskDto {
  lessonId: string;
  title: string;
  goalDescription: string;
  successCriteria: string;
  lessonExamPassed: boolean;
}

export interface LatestScenarioExamResponse {
  scenario: {
    id: string;
    title: string;
    unlocked: boolean;
    passedLessonCount: number;
    totalLessonCount: number;
    examPassed: boolean;
    tasks: ScenarioExamTaskDto[];
  };
  session: ConversationSessionDto | null;
}

export interface StartConversationResult {
  session: ConversationSessionDto;
  created: boolean;
}

export interface TranscribeAudioResponse {
  transcript: string;
  durationMs: number | null;
  model: string;
}

export interface SubmitTurnResponse {
  session: {
    id: string;
    mode: ConversationSessionMode;
    status: ConversationSessionStatus;
    turnCount: number;
    maxTurns: number;
    hintCount: number;
    maxHints: number | null;
    highestAssistanceLevel: AssistanceLevel;
  };
  userTurn: ConversationTurnDto;
  assistantTurn: ConversationTurnDto;
  shouldWrapUp: boolean;
}

export interface FinishConversationResponse {
  sessionId: string;
  mode: ConversationSessionMode;
  status: ConversationSessionStatus;
  evidenceId: string;
  highestAssistanceLevel: AssistanceLevel;
  hintCount: number;
  maxHints: number | null;
  passed: boolean | null;
  outcome: EvidenceOutcome;
  overallFeedback: string;
  strengths: string[];
  checklist: ConversationChecklistItemDto[];
  demonstratedKnowledgeItemIds: string[];
  corrections: ConversationCorrectionDto[];
  completedAt: string;
}

interface MaterialLessonLike {
  previewExpressionsJson: unknown;
  materials?: Array<{
    knowledgeLinks: Array<{
      knowledgeItem: {
        id: string;
        expression: string;
        meaningZh: string;
      };
    }>;
  }>;
}

interface ScenarioPathLessonLike extends MaterialLessonLike {
  id: string;
  title: string;
  summary: string;
  communicationTask: {
    id: string;
    goalDescription: string;
    successCriteria: string;
  } | null;
  conversationSessions?: Array<{
    mode?: ConversationSessionMode;
    status?: ConversationSessionStatus;
    passed: boolean | null;
  }>;
}

@Injectable()
export class ConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly coach: ConversationCoachService,
    private readonly masteryDerivation: MasteryDerivationService,
    @Inject(STT_CLIENT_TOKEN) private readonly sttClient: SttClient,
  ) {}

  async getLatestConversation(
    userId: string,
    lessonId: string,
    rawMode?: string,
  ): Promise<LatestConversationResponse> {
    this.assertUuidOrNotFound(lessonId);

    const parsedMode = rawMode
      ? lessonConversationModeSchema.safeParse(rawMode)
      : { success: true as const, data: 'practice' as const };
    if (!parsedMode.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid conversation mode. Expected practice or lesson_exam.',
      });
    }
    const mode = parsedMode.data as ConversationSessionMode;

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        archivedAt: null,
        path: { userId, scenario: { archivedAt: null } },
      },
      include: {
        path: {
          select: {
            id: true,
            scenarioId: true,
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              select: { id: true },
            },
          },
        },
        communicationTask: true,
        conversationSessions: {
          where: {
            userId,
            status: {
              in: [
                ConversationSessionStatus.active,
                ConversationSessionStatus.completed,
              ],
            },
          },
          orderBy: { createdAt: 'desc' },
          include: {
            turns: {
              orderBy: { turnIndex: 'asc' },
            },
          },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    const sessions = lesson.conversationSessions ?? [];
    const latestSession =
      sessions.find(
        (s) => (s.mode ?? ConversationSessionMode.practice) === mode,
      ) ?? null;
    const lessonExamPassed = sessions.some(
      (s) =>
        s.mode === ConversationSessionMode.lesson_exam &&
        s.status === ConversationSessionStatus.completed &&
        s.passed === true,
    );

    const siblingLessons = lesson.path?.lessons ?? [];
    const currentIndex = siblingLessons.findIndex((item) => item.id === lesson.id);
    const nextLessonId =
      currentIndex >= 0 && currentIndex + 1 < siblingLessons.length
        ? (siblingLessons[currentIndex + 1]?.id ?? null)
        : null;

    return {
      lesson: {
        id: lesson.id,
        scenarioId: lesson.path?.scenarioId ?? null,
        title: lesson.title,
        nextLessonId,
        lessonExamPassed,
        communicationTask: lesson.communicationTask
          ? {
              id: lesson.communicationTask.id,
              goalDescription: lesson.communicationTask.goalDescription,
              successCriteria: lesson.communicationTask.successCriteria,
            }
          : null,
      },
      session: latestSession ? this.mapSession(latestSession) : null,
    };
  }

  async startConversation(
    userId: string,
    lessonId: string,
    body: unknown,
  ): Promise<StartConversationResult> {
    this.assertUuidOrNotFound(lessonId);

    const parsed = createConversationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        archivedAt: null,
        path: { userId, scenario: { archivedAt: null } },
      },
      include: {
        communicationTask: true,
        path: {
          include: {
            scenario: true,
            user: {
              include: { profile: true },
            },
          },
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
    });

    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    if (!lesson.communicationTask) {
      throw new ConflictException({
        code: 'TASK_NOT_FOUND',
        message: '本课尚未配置沟通任务，无法开启语音陪练',
      });
    }

    const { idempotencyKey, forceNew } = parsed.data;
    const mode = parsed.data.mode as ConversationSessionMode;

    const existingByIdem = await this.prisma.conversationSession.findUnique({
      where: {
        userId_lessonId_idempotencyKey: {
          userId,
          lessonId,
          idempotencyKey,
        },
      },
      include: {
        turns: { orderBy: { turnIndex: 'asc' } },
      },
    });
    if (existingByIdem) {
      return { session: this.mapSession(existingByIdem), created: false };
    }

    if (!forceNew) {
      const existingActive = await this.prisma.conversationSession.findFirst({
        where: {
          userId,
          lessonId,
          mode,
          status: ConversationSessionStatus.active,
        },
        orderBy: { createdAt: 'desc' },
        include: {
          turns: { orderBy: { turnIndex: 'asc' } },
        },
      });
      if (existingActive) {
        return { session: this.mapSession(existingActive), created: false };
      }
    }

    const expressions = this.extractLessonExpressions(lesson);
    await this.aiQuota.assertAndConsume();

    let opening;
    try {
      opening = await this.coach.generateOpening({
        mode: mode as ConversationMode,
        selfAssessedLevel:
          lesson.path.user.profile?.selfAssessedLevel ?? 'beginner',
        scenarioTitle: lesson.path.scenario.title,
        lessonTitle: lesson.title,
        lessonSummary: lesson.summary,
        goalDescription: lesson.communicationTask.goalDescription,
        successCriteria: lesson.communicationTask.successCriteria,
        expressions,
      });
    } catch (error) {
      throw this.mapAiError(error);
    }

    const maxHints =
      mode === ConversationSessionMode.lesson_exam ? EXAM_MAX_HINTS : null;
    const scenarioId = lesson.path.scenarioId ?? lesson.path.scenario?.id ?? null;
    const learningPathId = lesson.pathId ?? lesson.path?.id ?? null;

    const createdSession = await this.prisma.$transaction(async (tx) => {
      if (forceNew) {
        await tx.conversationSession.updateMany({
          where: {
            userId,
            lessonId,
            mode,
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
          mode,
          scenarioId,
          learningPathId,
          lessonId,
          communicationTaskId: lesson.communicationTask!.id,
          idempotencyKey,
          status: ConversationSessionStatus.active,
          partnerRole: opening.partnerRole,
          sceneContextZh: opening.sceneContextZh,
          maxTurns: DEFAULT_MAX_TURNS,
          turnCount: 0,
          hintCount: 0,
          maxHints,
          highestAssistanceLevel: AssistanceLevel.none,
          turns: {
            create: {
              turnIndex: 0,
              speaker: ConversationSpeaker.assistant,
              textEn: opening.openingLineEn,
              translationZh: opening.openingTranslationZh,
              coachHintJson: opening.nextTurnAssist as unknown as Prisma.InputJsonValue,
            },
          },
        },
        include: {
          turns: { orderBy: { turnIndex: 'asc' } },
        },
      });
    });

    return { session: this.mapSession(createdSession), created: true };
  }

  async getLatestScenarioExam(
    userId: string,
    scenarioId: string,
  ): Promise<LatestScenarioExamResponse> {
    this.assertUuidOrNotFound(scenarioId);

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
      session: latestSession ? this.mapSession(latestSession) : null,
    };
  }

  async startScenarioExam(
    userId: string,
    scenarioId: string,
    body: unknown,
  ): Promise<StartConversationResult> {
    this.assertUuidOrNotFound(scenarioId);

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
      return { session: this.mapSession(existingByIdem), created: false };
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
        return { session: this.mapSession(existingActive), created: false };
      }
    }

    const scenarioTasks = this.buildScenarioTasks(activeLessons);
    const expressions = this.extractScenarioExpressions(activeLessons);
    const maxTurns = this.computeScenarioExamMaxTurns(activeLessons.length);

    await this.aiQuota.assertAndConsume();

    let opening;
    try {
      opening = await this.coach.generateOpening({
        mode: 'scenario_exam',
        selfAssessedLevel: scenario.user.profile?.selfAssessedLevel ?? 'beginner',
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
        scenarioTasks,
      });
    } catch (error) {
      throw this.mapAiError(error);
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
              coachHintJson: opening.nextTurnAssist as unknown as Prisma.InputJsonValue,
            },
          },
        },
        include: {
          turns: { orderBy: { turnIndex: 'asc' } },
        },
      });
    });

    return { session: this.mapSession(createdSession), created: true };
  }

  async transcribeAudio(
    userId: string,
    sessionId: string,
    file: UploadedAudioFile | undefined,
  ): Promise<TranscribeAudioResponse> {
    this.assertUuidOrNotFound(sessionId);

    const session = await this.prisma.conversationSession.findFirst({
      where: { id: sessionId, userId },
      select: { id: true, status: true },
    });

    if (!session) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Conversation session not found',
      });
    }

    if (session.status !== ConversationSessionStatus.active) {
      throw new ConflictException({
        code: 'SESSION_NOT_ACTIVE',
        message: '当前会话已结束，请开启新一轮对话',
      });
    }

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: '请上传有效的录音文件',
      });
    }

    if (file.size > MAX_AUDIO_BYTES || file.buffer.length > MAX_AUDIO_BYTES) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: '单段录音不能超过 5 MB',
      });
    }

    if (!isSupportedAudioFile(file)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: '不支持的音频格式，请使用 m4a/wav/mp3/webm 录音',
      });
    }

    await this.aiQuota.assertAndConsume();

    try {
      const result = await this.sttClient.transcribe({
        audioBuffer: file.buffer,
        filename: file.originalname || 'recording.m4a',
        mimeType: file.mimetype || 'audio/mp4',
        language: 'en',
      });
      return {
        transcript: result.transcript,
        durationMs: result.durationMs ?? null,
        model: result.model,
      };
    } catch (error) {
      if (error instanceof SttEmptyTranscriptError) {
        throw new HttpException(
          {
            code: 'STT_EMPTY_TRANSCRIPT',
            message: '未识别到清晰英文语音，请重录后再试',
          },
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      if (error instanceof SttTimeoutError) {
        throw new HttpException(
          {
            code: 'STT_TIMEOUT',
            message: '语音识别超时，请直接点击重试识别',
          },
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      if (error instanceof SttProviderError) {
        throw new HttpException(
          {
            code: 'STT_PROVIDER_ERROR',
            message: '语音识别服务暂时不可用，请重试或切换文字输入',
          },
          HttpStatus.BAD_GATEWAY,
        );
      }
      throw new HttpException(
        {
          code: 'STT_PROVIDER_ERROR',
          message: '语音识别失败，请重试',
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  async submitTurn(
    userId: string,
    sessionId: string,
    body: unknown,
  ): Promise<SubmitTurnResponse> {
    this.assertUuidOrNotFound(sessionId);

    const parsed = submitTurnSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const session = await this.loadFullSessionForTurnOrFinish(userId, sessionId);
    if (!session) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Conversation session not found',
      });
    }

    const mode = session.mode ?? ConversationSessionMode.practice;
    const { textEn, inputMode, assistanceLevel, sttDurationMs, idempotencyKey } =
      parsed.data;

    const existingUserTurn = session.turns.find(
      (t) => t.idempotencyKey === idempotencyKey,
    );
    if (existingUserTurn) {
      const pairedAssistant = session.turns.find(
        (t) => t.turnIndex === existingUserTurn.turnIndex + 1,
      );
      if (pairedAssistant) {
        return {
          session: {
            id: session.id,
            mode,
            status: session.status,
            turnCount: session.turnCount,
            maxTurns: session.maxTurns,
            hintCount: session.hintCount ?? 0,
            maxHints: session.maxHints ?? null,
            highestAssistanceLevel: session.highestAssistanceLevel,
          },
          userTurn: this.mapTurn(existingUserTurn, mode),
          assistantTurn: this.mapTurn(pairedAssistant, mode),
          shouldWrapUp: session.turnCount >= session.maxTurns,
        };
      }
    }

    if (session.status !== ConversationSessionStatus.active) {
      throw new ConflictException({
        code: 'SESSION_NOT_ACTIVE',
        message: '当前会话已结束，无法继续发言',
      });
    }

    if (session.turnCount >= session.maxTurns) {
      throw new ConflictException({
        code: 'SESSION_TURN_LIMIT_REACHED',
        message: '本场对话已达到轮次上限，请点击结束并生成结果',
      });
    }

    this.assertExamAssistanceAllowed(
      mode,
      assistanceLevel as AssistanceLevel,
      session.hintCount ?? 0,
      session.maxHints ?? null,
    );

    const context = this.buildSessionPromptContext(session);
    const nextUserTurnNumber = session.turnCount + 1;

    await this.aiQuota.assertAndConsume();

    let reply;
    try {
      reply = await this.coach.generateReply({
        mode: mode as ConversationMode,
        selfAssessedLevel: context.selfAssessedLevel,
        scenarioTitle: context.scenarioTitle,
        lessonTitle: context.lessonTitle,
        partnerRole: session.partnerRole,
        goalDescription: context.goalDescription,
        successCriteria: context.successCriteria,
        expressions: context.expressions,
        scenarioTasks: context.scenarioTasks,
        history: session.turns.map((t) => ({
          speaker: t.speaker,
          textEn: t.textEn,
        })),
        latestUserUtterance: textEn,
        nextUserTurnNumber,
        maxTurns: session.maxTurns,
      });
    } catch (error) {
      throw this.mapAiError(error);
    }

    const shouldWrapUp =
      reply.shouldWrapUp || nextUserTurnNumber >= session.maxTurns;
    const nextHighestAssistance = this.maxAssistanceLevel(
      session.highestAssistanceLevel,
      assistanceLevel as AssistanceLevel,
    );
    const nextHintCount =
      (session.hintCount ?? 0) +
      (assistanceLevel === AssistanceLevel.hint ? 1 : 0);
    const lastTurnIndex =
      session.turns.length > 0
        ? session.turns[session.turns.length - 1]!.turnIndex
        : -1;

    const saved = await this.prisma.$transaction(async (tx) => {
      const userTurn = await tx.conversationTurn.create({
        data: {
          sessionId: session.id,
          turnIndex: lastTurnIndex + 1,
          speaker: ConversationSpeaker.user,
          textEn,
          inputMode: inputMode as ConversationInputMode,
          assistanceLevel: assistanceLevel as AssistanceLevel,
          idempotencyKey,
          sttDurationMs: sttDurationMs ?? null,
        },
      });

      const assistantTurn = await tx.conversationTurn.create({
        data: {
          sessionId: session.id,
          turnIndex: lastTurnIndex + 2,
          speaker: ConversationSpeaker.assistant,
          textEn: reply.replyEn,
          translationZh: reply.translationZh,
          coachHintJson: reply.nextTurnAssist as unknown as Prisma.InputJsonValue,
        },
      });

      const updatedSession = await tx.conversationSession.update({
        where: { id: session.id },
        data: {
          turnCount: nextUserTurnNumber,
          hintCount: nextHintCount,
          highestAssistanceLevel: nextHighestAssistance,
        },
      });

      return { updatedSession, userTurn, assistantTurn };
    });

    return {
      session: {
        id: saved.updatedSession.id,
        mode,
        status: saved.updatedSession.status,
        turnCount: saved.updatedSession.turnCount,
        maxTurns: saved.updatedSession.maxTurns,
        hintCount: saved.updatedSession.hintCount ?? nextHintCount,
        maxHints: saved.updatedSession.maxHints ?? session.maxHints ?? null,
        highestAssistanceLevel: saved.updatedSession.highestAssistanceLevel,
      },
      userTurn: this.mapTurn(saved.userTurn, mode),
      assistantTurn: this.mapTurn(saved.assistantTurn, mode),
      shouldWrapUp,
    };
  }

  async finishConversation(
    userId: string,
    sessionId: string,
    body: unknown,
  ): Promise<FinishConversationResponse> {
    this.assertUuidOrNotFound(sessionId);

    const parsed = finishConversationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const session = await this.loadFullSessionForTurnOrFinish(userId, sessionId);
    if (!session) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Conversation session not found',
      });
    }

    const mode = session.mode ?? ConversationSessionMode.practice;

    if (
      session.status === ConversationSessionStatus.completed &&
      session.evidenceId &&
      session.summaryFeedbackJson
    ) {
      const cached = this.parseSummaryFeedback(session.summaryFeedbackJson);
      if (cached) {
        return {
          sessionId: session.id,
          mode,
          status: session.status,
          evidenceId: session.evidenceId,
          highestAssistanceLevel: session.highestAssistanceLevel,
          hintCount: session.hintCount ?? 0,
          maxHints: session.maxHints ?? null,
          passed: session.passed ?? null,
          outcome: cached.outcome,
          overallFeedback: cached.overallFeedback,
          strengths: cached.strengths,
          checklist: cached.checklist,
          demonstratedKnowledgeItemIds: cached.demonstratedKnowledgeItemIds,
          corrections: cached.corrections,
          completedAt: (session.completedAt ?? session.updatedAt).toISOString(),
        };
      }
    }

    if (session.status !== ConversationSessionStatus.active) {
      throw new ConflictException({
        code: 'SESSION_NOT_ACTIVE',
        message: '当前会话状态不可结束评估',
      });
    }

    const userTurns = session.turns.filter(
      (t) => t.speaker === ConversationSpeaker.user,
    );
    if (session.turnCount === 0 || userTurns.length === 0) {
      throw new BadRequestException({
        code: 'NO_USER_TURNS',
        message: '请至少完成 1 轮发言后再生成结果',
      });
    }

    const context = this.buildSessionPromptContext(session);
    const hintCount = session.hintCount ?? 0;

    await this.aiQuota.assertAndConsume();

    let evaluation;
    try {
      evaluation = await this.coach.evaluateSession({
        mode: mode as ConversationMode,
        selfAssessedLevel: context.selfAssessedLevel,
        scenarioTitle: context.scenarioTitle,
        lessonTitle: context.lessonTitle,
        partnerRole: session.partnerRole,
        goalDescription: context.goalDescription,
        successCriteria: context.successCriteria,
        highestAssistanceLevel: session.highestAssistanceLevel,
        hintCount,
        scenarioTasks: context.scenarioTasks,
        knowledgeItems: context.knowledgeItems,
        transcript: session.turns.map((t) => ({
          speaker: t.speaker,
          textEn: t.textEn,
          assistanceLevel: t.assistanceLevel,
        })),
      });
    } catch (error) {
      throw this.mapAiError(error);
    }

    const summaryFeedback: ConversationSummaryFeedbackDto = {
      outcome: evaluation.outcome as EvidenceOutcome,
      overallFeedback: evaluation.overallFeedback,
      strengths: evaluation.strengths,
      checklist: evaluation.checklist.map((item: ConversationChecklistItem) => ({
        label: item.label,
        lessonId: item.lessonId ?? null,
        passed: item.passed,
        evidenceZh: item.evidenceZh,
      })),
      demonstratedKnowledgeItemIds: evaluation.demonstratedKnowledgeItemIds,
      corrections: evaluation.corrections.map((c) => ({
        category: c.category as ErrorCategory,
        originalSegment: c.originalSegment,
        suggestedSegment: c.suggestedSegment,
        reasonZh: c.reasonZh,
        knowledgeItemId: c.knowledgeItemId ?? null,
      })),
    };

    const passed = this.computeExamPassed(
      mode,
      summaryFeedback,
      session.highestAssistanceLevel,
      hintCount,
      session.maxHints ?? null,
    );

    const userAnswerSummary = userTurns
      .map((t, idx) => `[Turn ${idx + 1}] ${t.textEn}`)
      .join('\n')
      .slice(0, 4000);
    const completedAt = new Date();
    const scenarioId =
      session.scenarioId ?? session.lesson?.path?.scenarioId ?? null;

    const result = await this.prisma.$transaction(async (tx) => {
      const evidence = await tx.evidenceRecord.create({
        data: {
          userId,
          lessonId: session.lessonId,
          communicationTaskId: session.communicationTaskId,
          conversationSessionId: session.id,
          idempotencyKey: parsed.data.idempotencyKey,
          sourceType: EvidenceSourceType.conversation,
          assistanceLevel: session.highestAssistanceLevel,
          userAnswer: userAnswerSummary,
          outcome: summaryFeedback.outcome,
          feedbackJson: summaryFeedback as unknown as Prisma.InputJsonValue,
        },
      });

      const touchedKnowledgeIds = new Set<string>();
      for (const correction of summaryFeedback.corrections) {
        if (correction.knowledgeItemId) {
          touchedKnowledgeIds.add(correction.knowledgeItemId);
        }
        await tx.errorRecord.create({
          data: {
            userId,
            evidenceId: evidence.id,
            lessonId: session.lessonId,
            knowledgeItemId: correction.knowledgeItemId,
            errorCategory: correction.category,
            wrongText: correction.originalSegment,
            correctedText: correction.suggestedSegment,
            reasonZh: correction.reasonZh,
          },
        });
      }

      for (const knowledgeItemId of summaryFeedback.demonstratedKnowledgeItemIds) {
        touchedKnowledgeIds.add(knowledgeItemId);
        await tx.evidenceRecord.create({
          data: {
            userId,
            lessonId: session.lessonId,
            communicationTaskId: null,
            knowledgeItemId,
            conversationSessionId: session.id,
            idempotencyKey: `${parsed.data.idempotencyKey}:ki:${knowledgeItemId}`,
            sourceType: EvidenceSourceType.conversation,
            assistanceLevel: session.highestAssistanceLevel,
            userAnswer: userAnswerSummary,
            outcome: EvidenceOutcome.pass,
            feedbackJson: {
              demonstratedInSessionId: session.id,
              mode,
            } as Prisma.InputJsonValue,
          },
        });
      }

      for (const knowledgeItemId of touchedKnowledgeIds) {
        await this.masteryDerivation.recomputeKnowledgeItem(
          tx,
          userId,
          knowledgeItemId,
        );
      }

      await tx.conversationSession.update({
        where: { id: session.id },
        data: {
          status: ConversationSessionStatus.completed,
          completedAt,
          evidenceId: evidence.id,
          passed,
          summaryFeedbackJson: summaryFeedback as unknown as Prisma.InputJsonValue,
        },
      });

      if (mode === ConversationSessionMode.lesson_exam && session.lessonId) {
        if (passed === true) {
          await tx.lessonProgress.upsert({
            where: {
              userId_lessonId: { userId, lessonId: session.lessonId },
            },
            create: {
              userId,
              lessonId: session.lessonId,
              status: LessonProgressStatus.completed,
              completedAt,
            },
            update: {
              status: LessonProgressStatus.completed,
              completedAt,
            },
          });
        } else {
          await tx.lessonProgress.upsert({
            where: {
              userId_lessonId: { userId, lessonId: session.lessonId },
            },
            create: {
              userId,
              lessonId: session.lessonId,
              status: LessonProgressStatus.in_progress,
            },
            update: {},
          });
        }
      }

      if (scenarioId && tx.scenario?.updateMany) {
        await tx.scenario.updateMany({
          where: { id: scenarioId, archivedAt: null },
          data: { updatedAt: completedAt },
        });
      }

      return evidence;
    });

    return {
      sessionId: session.id,
      mode,
      status: ConversationSessionStatus.completed,
      evidenceId: result.id,
      highestAssistanceLevel: session.highestAssistanceLevel,
      hintCount,
      maxHints: session.maxHints ?? null,
      passed,
      outcome: summaryFeedback.outcome,
      overallFeedback: summaryFeedback.overallFeedback,
      strengths: summaryFeedback.strengths,
      checklist: summaryFeedback.checklist,
      demonstratedKnowledgeItemIds: summaryFeedback.demonstratedKnowledgeItemIds,
      corrections: summaryFeedback.corrections,
      completedAt: completedAt.toISOString(),
    };
  }

  private async loadFullSessionForTurnOrFinish(
    userId: string,
    sessionId: string,
  ) {
    return this.prisma.conversationSession.findFirst({
      where: { id: sessionId, userId },
      include: {
        turns: { orderBy: { turnIndex: 'asc' } },
        communicationTask: true,
        scenario: {
          include: {
            user: { include: { profile: true } },
          },
        },
        learningPath: {
          include: {
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              include: {
                communicationTask: true,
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
        lesson: {
          include: {
            path: {
              include: {
                scenario: true,
                user: { include: { profile: true } },
              },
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
    });
  }

  private buildSessionPromptContext(session: {
    mode?: ConversationSessionMode;
    scenario?: {
      title: string;
      user?: { profile?: { selfAssessedLevel?: string | null } | null } | null;
    } | null;
    learningPath?: {
      lessons: ScenarioPathLessonLike[];
    } | null;
    communicationTask?: {
      goalDescription: string;
      successCriteria: string;
    } | null;
    lesson?: (MaterialLessonLike & {
      title: string;
      path: {
        scenario: { title: string };
        user: { profile: { selfAssessedLevel: string } | null };
      };
    }) | null;
  }) {
    const mode = session.mode ?? ConversationSessionMode.practice;
    if (mode === ConversationSessionMode.scenario_exam) {
      const lessons = session.learningPath?.lessons ?? [];
      const scenarioTasks = this.buildScenarioTasks(lessons);
      const knowledgeItems = this.extractScenarioKnowledgeItems(lessons);
      return {
        selfAssessedLevel:
          session.scenario?.user?.profile?.selfAssessedLevel ?? 'beginner',
        scenarioTitle: session.scenario?.title ?? 'Scenario Exam',
        lessonTitle: `${session.scenario?.title ?? 'Scenario'} · 场景综合大考`,
        goalDescription: scenarioTasks
          .map((t, i) => `${i + 1}. ${t.goalDescription}`)
          .join('；'),
        successCriteria: scenarioTasks
          .map((t, i) => `${i + 1}. ${t.successCriteria}`)
          .join('；'),
        expressions: this.extractScenarioExpressions(lessons),
        knowledgeItems,
        scenarioTasks,
      };
    }

    const lesson = session.lesson!;
    const knowledgeItems =
      lesson.materials?.[0]?.knowledgeLinks.map((link) => ({
        id: link.knowledgeItem.id,
        expression: link.knowledgeItem.expression,
        meaningZh: link.knowledgeItem.meaningZh,
      })) ?? [];

    return {
      selfAssessedLevel:
        lesson.path.user.profile?.selfAssessedLevel ?? 'beginner',
      scenarioTitle: lesson.path.scenario.title,
      lessonTitle: lesson.title,
      goalDescription: session.communicationTask?.goalDescription ?? '',
      successCriteria: session.communicationTask?.successCriteria ?? '',
      expressions: this.extractLessonExpressions(lesson),
      knowledgeItems,
      scenarioTasks: undefined,
    };
  }

  private assertExamAssistanceAllowed(
    mode: ConversationSessionMode,
    assistanceLevel: AssistanceLevel,
    hintCount: number,
    maxHints: number | null,
  ): void {
    if (!this.isExamMode(mode)) {
      return;
    }

    if (assistanceLevel === AssistanceLevel.full_reference) {
      throw new BadRequestException({
        code: 'EXAM_ASSISTANCE_NOT_ALLOWED',
        message: '考试模式禁止查看完整参考表达',
      });
    }

    if (
      assistanceLevel === AssistanceLevel.hint &&
      maxHints !== null &&
      hintCount >= maxHints
    ) {
      throw new BadRequestException({
        code: 'EXAM_HINT_LIMIT_REACHED',
        message: `本场考试最多仅允许使用 ${maxHints} 次关键词提示`,
      });
    }
  }

  private computeExamPassed(
    mode: ConversationSessionMode,
    feedback: ConversationSummaryFeedbackDto,
    highestAssistanceLevel: AssistanceLevel,
    hintCount: number,
    maxHints: number | null,
  ): boolean | null {
    if (!this.isExamMode(mode)) {
      return null;
    }

    const checklistAllPassed =
      feedback.checklist.length > 0 &&
      feedback.checklist.every((item) => item.passed);

    return (
      feedback.outcome === EvidenceOutcome.pass &&
      highestAssistanceLevel !== AssistanceLevel.full_reference &&
      (maxHints === null || hintCount <= maxHints) &&
      checklistAllPassed
    );
  }

  private isExamMode(mode: ConversationSessionMode): boolean {
    return (
      mode === ConversationSessionMode.lesson_exam ||
      mode === ConversationSessionMode.scenario_exam
    );
  }

  private computeScenarioExamMaxTurns(lessonCount: number): number {
    return Math.min(
      SCENARIO_EXAM_MAX_TURNS,
      Math.max(SCENARIO_EXAM_MIN_TURNS, lessonCount * 2 + 2),
    );
  }

  private buildScenarioTasks(
    lessons: ScenarioPathLessonLike[],
  ): ScenarioExamTaskContext[] {
    return lessons.map((lesson) => ({
      lessonId: lesson.id,
      title: lesson.title,
      goalDescription:
        lesson.communicationTask?.goalDescription ?? lesson.summary,
      successCriteria:
        lesson.communicationTask?.successCriteria ?? lesson.summary,
    }));
  }

  private extractLessonExpressions(
    lesson: MaterialLessonLike,
  ): ConversationExpressionContext[] {
    const materialLinks = lesson.materials?.[0]?.knowledgeLinks ?? [];
    if (materialLinks.length > 0) {
      return materialLinks.map((link) => ({
        id: link.knowledgeItem.id,
        english: link.knowledgeItem.expression,
        meaningZh: link.knowledgeItem.meaningZh,
      }));
    }

    if (Array.isArray(lesson.previewExpressionsJson)) {
      return lesson.previewExpressionsJson
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((expr) => ({
          english: expr,
          meaningZh: '',
        }));
    }

    return [];
  }

  private extractScenarioExpressions(
    lessons: MaterialLessonLike[],
  ): ConversationExpressionContext[] {
    const seen = new Set<string>();
    const result: ConversationExpressionContext[] = [];
    for (const lesson of lessons) {
      for (const expr of this.extractLessonExpressions(lesson)) {
        const key = expr.english.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          result.push(expr);
        }
      }
    }
    return result;
  }

  private extractScenarioKnowledgeItems(
    lessons: MaterialLessonLike[],
  ): Array<{ id: string; expression: string; meaningZh: string }> {
    const seen = new Set<string>();
    const items: Array<{ id: string; expression: string; meaningZh: string }> = [];
    for (const lesson of lessons) {
      const links = lesson.materials?.[0]?.knowledgeLinks ?? [];
      for (const link of links) {
        if (!seen.has(link.knowledgeItem.id)) {
          seen.add(link.knowledgeItem.id);
          items.push({
            id: link.knowledgeItem.id,
            expression: link.knowledgeItem.expression,
            meaningZh: link.knowledgeItem.meaningZh,
          });
        }
      }
    }
    return items;
  }

  private sanitizeCoachHint(
    hint: NextTurnAssist | null,
    mode: ConversationSessionMode,
  ): NextTurnAssist | null {
    if (!hint) {
      return null;
    }
    if (!this.isExamMode(mode)) {
      return hint;
    }
    return {
      hintKeywords: hint.hintKeywords,
      hintPattern: hint.hintPattern,
      fullReferenceEn: '',
    };
  }

  private maxAssistanceLevel(
    current: AssistanceLevel,
    incoming: AssistanceLevel,
  ): AssistanceLevel {
    return ASSISTANCE_RANK[incoming] > ASSISTANCE_RANK[current]
      ? incoming
      : current;
  }

  private mapAiError(error: unknown): HttpException {
    if (error instanceof AiTimeoutError) {
      return new HttpException(
        { code: 'AI_TIMEOUT', message: 'AI 响应超时，请直接重试' },
        HttpStatus.GATEWAY_TIMEOUT,
      );
    }
    if (error instanceof AiInvalidOutputError) {
      return new HttpException(
        { code: 'AI_INVALID_OUTPUT', message: 'AI 输出不符合规范，请重试' },
        HttpStatus.BAD_GATEWAY,
      );
    }
    return new HttpException(
      { code: 'AI_PROVIDER_ERROR', message: 'AI 对话服务暂时不可用，请重试' },
      HttpStatus.BAD_GATEWAY,
    );
  }

  private assertUuidOrNotFound(id: string): void {
    if (!uuidSchema.safeParse(id).success) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Resource not found',
      });
    }
  }

  private parseSummaryFeedback(
    raw: unknown,
  ): ConversationSummaryFeedbackDto | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const obj = raw as Partial<ConversationSummaryFeedbackDto>;
    if (!obj.outcome || typeof obj.overallFeedback !== 'string') {
      return null;
    }
    return {
      outcome: obj.outcome,
      overallFeedback: obj.overallFeedback,
      strengths: Array.isArray(obj.strengths) ? obj.strengths : [],
      checklist: Array.isArray(obj.checklist) ? obj.checklist : [],
      demonstratedKnowledgeItemIds: Array.isArray(
        obj.demonstratedKnowledgeItemIds,
      )
        ? obj.demonstratedKnowledgeItemIds
        : [],
      corrections: Array.isArray(obj.corrections) ? obj.corrections : [],
    };
  }

  private mapTurn(
    turn: {
      id: string;
      turnIndex: number;
      speaker: ConversationSpeaker;
      textEn: string;
      translationZh: string | null;
      inputMode: ConversationInputMode | null;
      assistanceLevel: AssistanceLevel | null;
      coachHintJson: unknown;
      createdAt: Date;
    },
    mode: ConversationSessionMode,
  ): ConversationTurnDto {
    const rawHint =
      turn.coachHintJson && typeof turn.coachHintJson === 'object'
        ? (turn.coachHintJson as NextTurnAssist)
        : null;

    return {
      id: turn.id,
      turnIndex: turn.turnIndex,
      speaker: turn.speaker,
      textEn: turn.textEn,
      translationZh: turn.translationZh,
      inputMode: turn.inputMode,
      assistanceLevel: turn.assistanceLevel,
      coachHint: this.sanitizeCoachHint(rawHint, mode),
      createdAt: turn.createdAt.toISOString(),
    };
  }

  private mapSession(session: {
    id: string;
    mode?: ConversationSessionMode;
    status: ConversationSessionStatus;
    partnerRole: string;
    sceneContextZh: string;
    maxTurns: number;
    turnCount: number;
    hintCount?: number;
    maxHints?: number | null;
    passed?: boolean | null;
    highestAssistanceLevel: AssistanceLevel;
    evidenceId: string | null;
    summaryFeedbackJson: unknown;
    startedAt: Date;
    completedAt: Date | null;
    turns: Array<{
      id: string;
      turnIndex: number;
      speaker: ConversationSpeaker;
      textEn: string;
      translationZh: string | null;
      inputMode: ConversationInputMode | null;
      assistanceLevel: AssistanceLevel | null;
      coachHintJson: unknown;
      createdAt: Date;
    }>;
  }): ConversationSessionDto {
    const mode = session.mode ?? ConversationSessionMode.practice;
    return {
      id: session.id,
      mode,
      status: session.status,
      partnerRole: session.partnerRole,
      sceneContextZh: session.sceneContextZh,
      maxTurns: session.maxTurns,
      turnCount: session.turnCount,
      hintCount: session.hintCount ?? 0,
      maxHints: session.maxHints ?? null,
      passed: session.passed ?? null,
      highestAssistanceLevel: session.highestAssistanceLevel,
      evidenceId: session.evidenceId,
      summaryFeedback: this.parseSummaryFeedback(session.summaryFeedbackJson),
      startedAt: session.startedAt.toISOString(),
      completedAt: session.completedAt ? session.completedAt.toISOString() : null,
      turns: session.turns.map((t) => this.mapTurn(t, mode)),
    };
  }
}
