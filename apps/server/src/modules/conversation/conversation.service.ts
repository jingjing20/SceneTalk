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
  ConversationSessionStatus,
  ConversationSpeaker,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  LessonMaterialStatus,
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
import { ConversationExpressionContext } from '../../ai/conversation.prompt';
import { NextTurnAssist } from '../../ai/conversation.schema';
import { STT_CLIENT_TOKEN, SttClient } from '../../ai/stt-client.interface';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import {
  createConversationSchema,
  DEFAULT_MAX_TURNS,
  finishConversationSchema,
  isSupportedAudioFile,
  MAX_AUDIO_BYTES,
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

export interface ConversationSummaryFeedbackDto {
  outcome: EvidenceOutcome;
  overallFeedback: string;
  strengths: string[];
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
  status: ConversationSessionStatus;
  partnerRole: string;
  sceneContextZh: string;
  maxTurns: number;
  turnCount: number;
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
    title: string;
    communicationTask: {
      id: string;
      goalDescription: string;
      successCriteria: string;
    } | null;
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
    status: ConversationSessionStatus;
    turnCount: number;
    maxTurns: number;
    highestAssistanceLevel: AssistanceLevel;
  };
  userTurn: ConversationTurnDto;
  assistantTurn: ConversationTurnDto;
  shouldWrapUp: boolean;
}

export interface FinishConversationResponse {
  sessionId: string;
  status: ConversationSessionStatus;
  evidenceId: string;
  highestAssistanceLevel: AssistanceLevel;
  outcome: EvidenceOutcome;
  overallFeedback: string;
  strengths: string[];
  corrections: ConversationCorrectionDto[];
  completedAt: string;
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
  ): Promise<LatestConversationResponse> {
    this.assertUuidOrNotFound(lessonId);

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        archivedAt: null,
        path: { userId, scenario: { archivedAt: null } },
      },
      include: {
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
          take: 1,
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

    const latestSession = lesson.conversationSessions[0] ?? null;

    return {
      lesson: {
        id: lesson.id,
        title: lesson.title,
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

    const createdSession = await this.prisma.$transaction(async (tx) => {
      if (forceNew) {
        await tx.conversationSession.updateMany({
          where: {
            userId,
            lessonId,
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
          lessonId,
          communicationTaskId: lesson.communicationTask!.id,
          idempotencyKey,
          status: ConversationSessionStatus.active,
          partnerRole: opening.partnerRole,
          sceneContextZh: opening.sceneContextZh,
          maxTurns: DEFAULT_MAX_TURNS,
          turnCount: 0,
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
        message: '当前陪练会话已结束，请开启新一轮陪练',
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

    const session = await this.prisma.conversationSession.findFirst({
      where: { id: sessionId, userId },
      include: {
        turns: { orderBy: { turnIndex: 'asc' } },
        communicationTask: true,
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

    if (!session) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Conversation session not found',
      });
    }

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
            status: session.status,
            turnCount: session.turnCount,
            maxTurns: session.maxTurns,
            highestAssistanceLevel: session.highestAssistanceLevel,
          },
          userTurn: this.mapTurn(existingUserTurn),
          assistantTurn: this.mapTurn(pairedAssistant),
          shouldWrapUp: session.turnCount >= session.maxTurns,
        };
      }
    }

    if (session.status !== ConversationSessionStatus.active) {
      throw new ConflictException({
        code: 'SESSION_NOT_ACTIVE',
        message: '当前陪练会话已结束，无法继续发言',
      });
    }

    if (session.turnCount >= session.maxTurns) {
      throw new ConflictException({
        code: 'SESSION_TURN_LIMIT_REACHED',
        message: '本轮陪练已达到轮次上限，请点击结束并查看任务反馈',
      });
    }

    const nextUserTurnNumber = session.turnCount + 1;
    const expressions = this.extractLessonExpressions(session.lesson);

    await this.aiQuota.assertAndConsume();

    let reply;
    try {
      reply = await this.coach.generateReply({
        selfAssessedLevel:
          session.lesson.path.user.profile?.selfAssessedLevel ?? 'beginner',
        scenarioTitle: session.lesson.path.scenario.title,
        lessonTitle: session.lesson.title,
        partnerRole: session.partnerRole,
        goalDescription: session.communicationTask.goalDescription,
        successCriteria: session.communicationTask.successCriteria,
        expressions,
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
          highestAssistanceLevel: nextHighestAssistance,
        },
      });

      return { updatedSession, userTurn, assistantTurn };
    });

    return {
      session: {
        id: saved.updatedSession.id,
        status: saved.updatedSession.status,
        turnCount: saved.updatedSession.turnCount,
        maxTurns: saved.updatedSession.maxTurns,
        highestAssistanceLevel: saved.updatedSession.highestAssistanceLevel,
      },
      userTurn: this.mapTurn(saved.userTurn),
      assistantTurn: this.mapTurn(saved.assistantTurn),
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

    const session = await this.prisma.conversationSession.findFirst({
      where: { id: sessionId, userId },
      include: {
        turns: { orderBy: { turnIndex: 'asc' } },
        communicationTask: true,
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

    if (!session) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Conversation session not found',
      });
    }

    if (
      session.status === ConversationSessionStatus.completed &&
      session.evidenceId &&
      session.summaryFeedbackJson
    ) {
      const cached = this.parseSummaryFeedback(session.summaryFeedbackJson);
      if (cached) {
        return {
          sessionId: session.id,
          status: session.status,
          evidenceId: session.evidenceId,
          highestAssistanceLevel: session.highestAssistanceLevel,
          outcome: cached.outcome,
          overallFeedback: cached.overallFeedback,
          strengths: cached.strengths,
          corrections: cached.corrections,
          completedAt: (session.completedAt ?? session.updatedAt).toISOString(),
        };
      }
    }

    if (session.status !== ConversationSessionStatus.active) {
      throw new ConflictException({
        code: 'SESSION_NOT_ACTIVE',
        message: '当前陪练会话状态不可结束评估',
      });
    }

    const userTurns = session.turns.filter(
      (t) => t.speaker === ConversationSpeaker.user,
    );
    if (session.turnCount === 0 || userTurns.length === 0) {
      throw new BadRequestException({
        code: 'NO_USER_TURNS',
        message: '请至少完成 1 轮发言后再生成任务反馈',
      });
    }

    const knowledgeItems =
      session.lesson.materials[0]?.knowledgeLinks.map((link) => ({
        id: link.knowledgeItem.id,
        expression: link.knowledgeItem.expression,
        meaningZh: link.knowledgeItem.meaningZh,
      })) ?? [];

    await this.aiQuota.assertAndConsume();

    let evaluation;
    try {
      evaluation = await this.coach.evaluateSession({
        selfAssessedLevel:
          session.lesson.path.user.profile?.selfAssessedLevel ?? 'beginner',
        scenarioTitle: session.lesson.path.scenario.title,
        lessonTitle: session.lesson.title,
        partnerRole: session.partnerRole,
        goalDescription: session.communicationTask.goalDescription,
        successCriteria: session.communicationTask.successCriteria,
        highestAssistanceLevel: session.highestAssistanceLevel,
        knowledgeItems,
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
      corrections: evaluation.corrections.map((c) => ({
        category: c.category as ErrorCategory,
        originalSegment: c.originalSegment,
        suggestedSegment: c.suggestedSegment,
        reasonZh: c.reasonZh,
        knowledgeItemId: c.knowledgeItemId ?? null,
      })),
    };

    const userAnswerSummary = userTurns
      .map((t, idx) => `[Turn ${idx + 1}] ${t.textEn}`)
      .join('\n')
      .slice(0, 4000);
    const completedAt = new Date();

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
          summaryFeedbackJson: summaryFeedback as unknown as Prisma.InputJsonValue,
        },
      });

      return evidence;
    });

    return {
      sessionId: session.id,
      status: ConversationSessionStatus.completed,
      evidenceId: result.id,
      highestAssistanceLevel: session.highestAssistanceLevel,
      outcome: summaryFeedback.outcome,
      overallFeedback: summaryFeedback.overallFeedback,
      strengths: summaryFeedback.strengths,
      corrections: summaryFeedback.corrections,
      completedAt: completedAt.toISOString(),
    };
  }

  private extractLessonExpressions(lesson: {
    previewExpressionsJson: unknown;
    materials: Array<{
      knowledgeLinks: Array<{
        knowledgeItem: {
          id: string;
          expression: string;
          meaningZh: string;
        };
      }>;
    }>;
  }): ConversationExpressionContext[] {
    const materialLinks = lesson.materials[0]?.knowledgeLinks ?? [];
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
      { code: 'AI_PROVIDER_ERROR', message: 'AI 陪练服务暂时不可用，请重试' },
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
      corrections: Array.isArray(obj.corrections) ? obj.corrections : [],
    };
  }

  private mapTurn(turn: {
    id: string;
    turnIndex: number;
    speaker: ConversationSpeaker;
    textEn: string;
    translationZh: string | null;
    inputMode: ConversationInputMode | null;
    assistanceLevel: AssistanceLevel | null;
    coachHintJson: unknown;
    createdAt: Date;
  }): ConversationTurnDto {
    const coachHint =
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
      coachHint,
      createdAt: turn.createdAt.toISOString(),
    };
  }

  private mapSession(session: {
    id: string;
    status: ConversationSessionStatus;
    partnerRole: string;
    sceneContextZh: string;
    maxTurns: number;
    turnCount: number;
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
    return {
      id: session.id,
      status: session.status,
      partnerRole: session.partnerRole,
      sceneContextZh: session.sceneContextZh,
      maxTurns: session.maxTurns,
      turnCount: session.turnCount,
      highestAssistanceLevel: session.highestAssistanceLevel,
      evidenceId: session.evidenceId,
      summaryFeedback: this.parseSummaryFeedback(session.summaryFeedbackJson),
      startedAt: session.startedAt.toISOString(),
      completedAt: session.completedAt ? session.completedAt.toISOString() : null,
      turns: session.turns.map((t) => this.mapTurn(t)),
    };
  }
}
