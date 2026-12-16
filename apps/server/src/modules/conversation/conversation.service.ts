import {
  BadRequestException,
  ConflictException,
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
import { AiQuotaService } from '../../ai/ai-quota.service';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import { ConversationMode } from '../../ai/conversation.schema';
import { SpeechTranscriptionService } from '../../ai/speech-transcription.service';
import { runWithTraceContext } from '../../infra/observability/langfuse';
import { isPrismaUniqueConstraintError } from '../../infra/prisma/prisma-errors';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { ConversationEvaluationService } from './conversation-evaluation.service';
import {
  createConversationSchema,
  DEFAULT_MAX_TURNS,
  EXAM_MAX_HINTS,
  lessonConversationModeSchema,
  submitTurnSchema,
  UploadedAudioFile,
} from './conversation.dto';
import {
  applyLocalRevealsToTurns,
  assertExamAssistanceAllowed,
  assertUuidOrNotFound,
  buildSessionPromptContext,
  computeInteractionMetrics,
  extractLessonExpressions,
  extractLessonListeningIntents,
  loadFullConversationSession,
  mapConversationAiError,
  mapConversationSession,
  mapConversationTurn,
  maxAssistanceLevel,
  persistTurnReveals,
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

class TurnConcurrencyConflictError extends Error {}

@Injectable()
export class ConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly coach: ConversationCoachService,
    private readonly scenarioExam: ScenarioExamService,
    private readonly evaluation: ConversationEvaluationService,
    private readonly speechTranscription: SpeechTranscriptionService,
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
    const listeningIntents = extractLessonListeningIntents(lesson);
    await this.aiQuota.assertAndConsume();

    const communicationTask = lesson.communicationTask;
    let opening;
    try {
      opening = await runWithTraceContext(
        {
          userId,
          metadata: { lessonId, mode },
        },
        () =>
          this.coach.generateOpening({
            mode: mode as ConversationMode,
            selfAssessedLevel:
              lesson.path.user.profile?.selfAssessedLevel ?? 'beginner',
            scenarioTitle: lesson.path.scenario.title,
            lessonTitle: lesson.title,
            lessonSummary: lesson.summary,
            goalDescription: communicationTask.goalDescription,
            successCriteria: communicationTask.successCriteria,
            expressions,
            listeningIntents,
          }),
      );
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

    return runWithTraceContext(
      { userId, sessionId: session.id },
      () => this.speechTranscription.transcribeUploadedAudio(file),
    );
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
    const {
      textEn,
      inputMode,
      assistanceLevel,
      sttDurationMs,
      idempotencyKey,
      revealedTranscriptTurnIds,
      revealedTranslationTurnIds,
    } = parsed.data;

    const existingResponse = this.buildIdempotentTurnResponse(
      session,
      idempotencyKey,
      mode,
    );
    if (existingResponse) {
      return existingResponse;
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
      reply = await runWithTraceContext(
        {
          userId,
          sessionId: session.id,
          metadata: {
            mode,
            lessonId: session.lessonId,
            scenarioId: session.scenarioId,
          },
        },
        () =>
          this.coach.generateReply({
            mode: mode as ConversationMode,
            selfAssessedLevel: context.selfAssessedLevel,
            scenarioTitle: context.scenarioTitle,
            lessonTitle: context.lessonTitle,
            partnerRole: session.partnerRole,
            goalDescription: context.goalDescription,
            successCriteria: context.successCriteria,
            expressions: context.expressions,
            listeningIntents: context.listeningIntents,
            scenarioTasks: context.scenarioTasks,
            history: session.turns.map((t) => ({
              speaker: t.speaker,
              textEn: t.textEn,
            })),
            latestUserUtterance: textEn,
            nextUserTurnNumber,
            maxTurns: session.maxTurns,
          }),
      );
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

    let saved;
    try {
      saved = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.conversationSession.updateMany({
          where: {
            id: session.id,
            status: ConversationSessionStatus.active,
            turnCount: session.turnCount,
          },
          data: {
            turnCount: nextUserTurnNumber,
            hintCount: nextHintCount,
            highestAssistanceLevel: nextHighestAssistance,
          },
        });
        if (claimed.count !== 1) {
          throw new TurnConcurrencyConflictError();
        }

        await persistTurnReveals(
          tx,
          session.id,
          mode,
          revealedTranscriptTurnIds,
          revealedTranslationTurnIds,
        );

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

        return { userTurn, assistantTurn };
      });
    } catch (error) {
      if (
        error instanceof TurnConcurrencyConflictError ||
        isPrismaUniqueConstraintError(error)
      ) {
        return this.resolveTurnConflict(userId, sessionId, idempotencyKey, mode);
      }
      throw error;
    }

    const interactionMetrics = computeInteractionMetrics(mode, [
      ...applyLocalRevealsToTurns(
        mode,
        session.turns,
        revealedTranscriptTurnIds,
        revealedTranslationTurnIds,
      ),
      saved.userTurn,
      saved.assistantTurn,
    ]);

    return {
      session: {
        id: session.id,
        mode,
        status: ConversationSessionStatus.active,
        turnCount: nextUserTurnNumber,
        maxTurns: session.maxTurns,
        hintCount: nextHintCount,
        maxHints: session.maxHints ?? null,
        highestAssistanceLevel: nextHighestAssistance,
        interactionMetrics,
      },
      userTurn: mapConversationTurn(saved.userTurn, mode),
      assistantTurn: mapConversationTurn(saved.assistantTurn, mode),
      shouldWrapUp,
    };
  }

  private buildIdempotentTurnResponse(
    session: NonNullable<Awaited<ReturnType<typeof loadFullConversationSession>>>,
    idempotencyKey: string,
    mode: ConversationSessionMode,
  ): SubmitTurnResponse | null {
    const existingUserTurn = session.turns.find(
      (t) => t.idempotencyKey === idempotencyKey,
    );
    if (!existingUserTurn) {
      return null;
    }
    const pairedAssistant = session.turns.find(
      (t) => t.turnIndex === existingUserTurn.turnIndex + 1,
    );
    if (!pairedAssistant) {
      return null;
    }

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
        interactionMetrics: computeInteractionMetrics(mode, session.turns),
      },
      userTurn: mapConversationTurn(existingUserTurn, mode),
      assistantTurn: mapConversationTurn(pairedAssistant, mode),
      shouldWrapUp: session.turnCount >= session.maxTurns,
    };
  }

  private async resolveTurnConflict(
    userId: string,
    sessionId: string,
    idempotencyKey: string,
    fallbackMode: ConversationSessionMode,
  ): Promise<SubmitTurnResponse> {
    const latest = await loadFullConversationSession(
      this.prisma,
      userId,
      sessionId,
    );
    if (latest) {
      const mode = latest.mode ?? fallbackMode;
      const existing = this.buildIdempotentTurnResponse(
        latest,
        idempotencyKey,
        mode,
      );
      if (existing) {
        return existing;
      }
      if (latest.status !== ConversationSessionStatus.active) {
        throw new ConflictException({
          code: 'SESSION_NOT_ACTIVE',
          message: '当前会话已结束，无法继续发言',
        });
      }
    }

    throw new ConflictException({
      code: 'SESSION_CONCURRENT_UPDATE',
      message: '会话状态已更新，请刷新后重试',
    });
  }

  finishConversation(
    userId: string,
    sessionId: string,
    body: unknown,
  ): Promise<FinishConversationResponse> {
    return this.evaluation.finishConversation(userId, sessionId, body);
  }
}
