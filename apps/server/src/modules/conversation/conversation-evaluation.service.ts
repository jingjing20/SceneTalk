import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  LessonProgressStatus,
  Prisma,
} from '@prisma/client';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import {
  ConversationChecklistItem,
  ConversationMode,
} from '../../ai/conversation.schema';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import { finishConversationSchema } from './conversation.dto';
import {
  assertUuidOrNotFound,
  buildSessionPromptContext,
  computeExamPassed,
  loadFullConversationSession,
  mapConversationAiError,
  parseSummaryFeedback,
} from './conversation.helpers';
import {
  ConversationSummaryFeedbackDto,
  FinishConversationResponse,
} from './conversation.types';

@Injectable()
export class ConversationEvaluationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly coach: ConversationCoachService,
    private readonly masteryDerivation: MasteryDerivationService,
  ) {}

  async finishConversation(
    userId: string,
    sessionId: string,
    body: unknown,
  ): Promise<FinishConversationResponse> {
    assertUuidOrNotFound(sessionId);

    const parsed = finishConversationSchema.safeParse(body);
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

    if (
      session.status === ConversationSessionStatus.completed &&
      session.evidenceId &&
      session.summaryFeedbackJson
    ) {
      const cached = parseSummaryFeedback(session.summaryFeedbackJson);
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

    const context = buildSessionPromptContext(session);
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
      throw mapConversationAiError(error);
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

    const passed = computeExamPassed(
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
          summaryFeedbackJson:
            summaryFeedback as unknown as Prisma.InputJsonValue,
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
}
