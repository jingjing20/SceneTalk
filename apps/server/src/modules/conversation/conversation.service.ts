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
  LessonMaterialStatus,
  Prisma,
} from '@prisma/client';
import {
  SttEmptyTranscriptError,
  SttProviderError,
  SttTimeoutError,
} from '../../ai/ai-errors';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import { ConversationMode } from '../../ai/conversation.schema';
import { STT_CLIENT_TOKEN, SttClient } from '../../ai/stt-client.interface';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { ConversationEvaluationService } from './conversation-evaluation.service';
import {
  createConversationSchema,
  DEFAULT_MAX_TURNS,
  EXAM_MAX_HINTS,
  isSupportedAudioFile,
  lessonConversationModeSchema,
  MAX_AUDIO_BYTES,
  submitTurnSchema,
  UploadedAudioFile,
} from './conversation.dto';
import {
  assertExamAssistanceAllowed,
  assertUuidOrNotFound,
  buildSessionPromptContext,
  extractLessonExpressions,
  loadFullConversationSession,
  mapConversationAiError,
  mapConversationSession,
  mapConversationTurn,
  maxAssistanceLevel,
} from './conversation.helpers';
import {
  FinishConversationResponse,
  LatestConversationResponse,
  LatestScenarioExamResponse,
  StartConversationResult,
  SubmitTurnResponse,
  TranscribeAudioResponse,
} from './conversation.types';
import { ScenarioExamService } from './scenario-exam.service';

export * from './conversation.types';

@Injectable()
export class ConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly coach: ConversationCoachService,
    private readonly scenarioExam: ScenarioExamService,
    private readonly evaluation: ConversationEvaluationService,
    @Inject(STT_CLIENT_TOKEN) private readonly sttClient: SttClient,
  ) {}

  async getLatestConversation(
    userId: string,
    lessonId: string,
    rawMode?: string,
  ): Promise<LatestConversationResponse> {
    assertUuidOrNotFound(lessonId);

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
    const currentIndex = siblingLessons.findIndex(
      (item) => item.id === lesson.id,
    );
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
      session: latestSession ? mapConversationSession(latestSession) : null,
    };
  }

  async startConversation(
    userId: string,
    lessonId: string,
    body: unknown,
  ): Promise<StartConversationResult> {
    assertUuidOrNotFound(lessonId);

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
      return { session: mapConversationSession(existingByIdem), created: false };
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
        return {
          session: mapConversationSession(existingActive),
          created: false,
        };
      }
    }

    const expressions = extractLessonExpressions(lesson);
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
      throw mapConversationAiError(error);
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

  getLatestScenarioExam(
    userId: string,
    scenarioId: string,
  ): Promise<LatestScenarioExamResponse> {
    return this.scenarioExam.getLatestScenarioExam(userId, scenarioId);
  }

  startScenarioExam(
    userId: string,
    scenarioId: string,
    body: unknown,
  ): Promise<StartConversationResult> {
    return this.scenarioExam.startScenarioExam(userId, scenarioId, body);
  }

  async transcribeAudio(
    userId: string,
    sessionId: string,
    file: UploadedAudioFile | undefined,
  ): Promise<TranscribeAudioResponse> {
    assertUuidOrNotFound(sessionId);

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
    assertUuidOrNotFound(sessionId);

    const parsed = submitTurnSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const session = await loadFullConversationSession(
      this.prisma,
      userId,
      sessionId,
    );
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
          userTurn: mapConversationTurn(existingUserTurn, mode),
          assistantTurn: mapConversationTurn(pairedAssistant, mode),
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

    assertExamAssistanceAllowed(
      mode,
      assistanceLevel as AssistanceLevel,
      session.hintCount ?? 0,
      session.maxHints ?? null,
    );

    const context = buildSessionPromptContext(session);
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
      throw mapConversationAiError(error);
    }

    const shouldWrapUp =
      reply.shouldWrapUp || nextUserTurnNumber >= session.maxTurns;
    const nextHighestAssistance = maxAssistanceLevel(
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
          coachHintJson:
            reply.nextTurnAssist as unknown as Prisma.InputJsonValue,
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
      userTurn: mapConversationTurn(saved.userTurn, mode),
      assistantTurn: mapConversationTurn(saved.assistantTurn, mode),
      shouldWrapUp,
    };
  }

  finishConversation(
    userId: string,
    sessionId: string,
    body: unknown,
  ): Promise<FinishConversationResponse> {
    return this.evaluation.finishConversation(userId, sessionId, body);
  }
}
