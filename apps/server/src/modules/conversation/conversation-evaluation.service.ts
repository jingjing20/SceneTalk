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
  KnowledgeMasteryState,
  LessonProgressStatus,
  Prisma,
} from '@prisma/client';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { ConversationCoachService } from '../../ai/conversation-coach.service';
import {
  ConversationChecklistItem,
  ConversationMode,
} from '../../ai/conversation.schema';
import { runWithTraceContext } from '../../infra/observability/langfuse';
import { isPrismaUniqueConstraintError } from '../../infra/prisma/prisma-errors';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import { finishConversationSchema } from './conversation.dto';
import {
  applyLocalRevealsToTurns,
  assertUuidOrNotFound,
  buildSessionPromptContext,
  computeExamPassed,
  computeInteractionMetrics,
  loadFullConversationSession,
  mapConversationAiError,
  parseSummaryFeedback,
  persistTurnReveals,
} from './conversation.helpers';
import {
  ConversationSummaryFeedbackDto,
  FinishConversationResponse,
} from './conversation.types';

class FinishConcurrencyConflictError extends Error {}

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

    const existingCompleted = this.buildCompletedResponse(session, mode);
    if (existingCompleted) {
      return existingCompleted;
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
      evaluation = await runWithTraceContext(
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
          this.coach.evaluateSession({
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
          }),
      );
    } catch (error) {
      throw mapConversationAiError(error);
    }

    const validExpressionIds = new Set(
      context.knowledgeItems.map((item) => item.id),
    );
    const demonstratedItems = (evaluation.demonstratedKnowledgeItems ?? []).filter(
      item => validExpressionIds.has(item.knowledgeItemId),
    );

    const {
      idempotencyKey,
      revealedTranscriptTurnIds,
      revealedTranslationTurnIds,
    } = parsed.data;
    const turnsWithReveals = applyLocalRevealsToTurns(
      mode,
      session.turns,
      revealedTranscriptTurnIds,
      revealedTranslationTurnIds,
    );
    const interactionMetrics = computeInteractionMetrics(mode, turnsWithReveals);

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
      demonstratedItems,
      demonstratedKnowledgeItemIds: demonstratedItems.map(item => item.knowledgeItemId),
      corrections: evaluation.corrections.map((c) => ({
        category: c.category as ErrorCategory,
        originalSegment: c.originalSegment,
        suggestedSegment: c.suggestedSegment,
        reasonZh: c.reasonZh,
        knowledgeItemId:
          c.knowledgeItemId && validExpressionIds.has(c.knowledgeItemId)
            ? c.knowledgeItemId
            : null,
      })),
      interactionMetrics,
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

    let result;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.conversationSession.updateMany({
          where: {
            id: session.id,
            status: ConversationSessionStatus.active,
          },
          data: {
            status: ConversationSessionStatus.completed,
            completedAt,
            passed,
            summaryFeedbackJson:
              summaryFeedback as unknown as Prisma.InputJsonValue,
          },
        });
        if (claimed.count !== 1) {
          throw new FinishConcurrencyConflictError();
        }

        await persistTurnReveals(
          tx,
          session.id,
          mode,
          revealedTranscriptTurnIds,
          revealedTranslationTurnIds,
        );

        const evidence = await tx.evidenceRecord.create({
          data: {
            userId,
            lessonId: session.lessonId,
            communicationTaskId: session.communicationTaskId,
            conversationSessionId: session.id,
            idempotencyKey,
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

        for (const { knowledgeItemId, matchedUtteranceSegment } of demonstratedItems) {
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
              targetDemonstrated: true,
              outcome: EvidenceOutcome.pass,
              feedbackJson: {
                targetVerificationStatus: 'verified',
                matchedUtteranceSegment,
                demonstratedInSessionId: session.id,
                mode,
              } as Prisma.InputJsonValue,
            },
          });
        }

        await tx.conversationSession.update({
          where: { id: session.id },
          data: { evidenceId: evidence.id },
        });

        if (mode === ConversationSessionMode.lesson_exam && session.lessonId) {
          if (passed === true) {
            const existingProgress = tx.lessonProgress?.findUnique
              ? await tx.lessonProgress.findUnique({
                  where: {
                    userId_lessonId: { userId, lessonId: session.lessonId },
                  },
                  select: { completedAt: true },
                })
              : null;
            const preservedCompletedAt =
              existingProgress?.completedAt ?? completedAt;

            await tx.lessonProgress.upsert({
              where: {
                userId_lessonId: { userId, lessonId: session.lessonId },
              },
              create: {
                userId,
                lessonId: session.lessonId,
                status: LessonProgressStatus.completed,
                completedAt: preservedCompletedAt,
              },
              update: {
                status: LessonProgressStatus.completed,
                completedAt: preservedCompletedAt,
              },
            });

            if (tx.lessonKnowledgeItem?.findMany) {
              const unscheduledLinks = await tx.lessonKnowledgeItem.findMany({
                where: {
                  lessonId: session.lessonId,
                  knowledgeItem: {
                    userId,
                    nextReviewAt: null,
                    masteryState: {
                      in: [
                        KnowledgeMasteryState.unseen,
                        KnowledgeMasteryState.exposed,
                      ],
                    },
                  },
                },
                select: { knowledgeItemId: true },
              });
              for (const link of unscheduledLinks) {
                touchedKnowledgeIds.add(link.knowledgeItemId);
              }
            }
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

        for (const knowledgeItemId of touchedKnowledgeIds) {
          await this.masteryDerivation.recomputeKnowledgeItem(
            tx,
            userId,
            knowledgeItemId,
          );
        }

        if (scenarioId && tx.scenario?.updateMany) {
          await tx.scenario.updateMany({
            where: { id: scenarioId, archivedAt: null },
            data: { updatedAt: completedAt },
          });
        }

        return evidence;
      });
    } catch (error) {
      if (
        error instanceof FinishConcurrencyConflictError ||
        isPrismaUniqueConstraintError(error)
      ) {
        return this.resolveFinishConflict(userId, sessionId, mode);
      }
      throw error;
    }

    return {
      sessionId: session.id,
      mode,
      status: ConversationSessionStatus.completed,
      evidenceId: result.id,
      highestAssistanceLevel: session.highestAssistanceLevel,
      hintCount,
      maxHints: session.maxHints ?? null,
      passed,
      interactionMetrics,
      outcome: summaryFeedback.outcome,
      overallFeedback: summaryFeedback.overallFeedback,
      strengths: summaryFeedback.strengths,
      checklist: summaryFeedback.checklist,
      demonstratedItems,
      demonstratedKnowledgeItemIds: summaryFeedback.demonstratedKnowledgeItemIds,
      corrections: summaryFeedback.corrections,
      completedAt: completedAt.toISOString(),
    };
  }

  private buildCompletedResponse(
    session: NonNullable<Awaited<ReturnType<typeof loadFullConversationSession>>>,
    mode: ConversationSessionMode,
  ): FinishConversationResponse | null {
    if (
      session.status !== ConversationSessionStatus.completed ||
      !session.evidenceId ||
      !session.summaryFeedbackJson
    ) {
      return null;
    }

    const cached = parseSummaryFeedback(session.summaryFeedbackJson);
    if (!cached) {
      return null;
    }

    return {
      sessionId: session.id,
      mode,
      status: session.status,
      evidenceId: session.evidenceId,
      highestAssistanceLevel: session.highestAssistanceLevel,
      hintCount: session.hintCount ?? 0,
      maxHints: session.maxHints ?? null,
      passed: session.passed ?? null,
      interactionMetrics:
        cached.interactionMetrics ??
        computeInteractionMetrics(mode, session.turns),
      outcome: cached.outcome,
      overallFeedback: cached.overallFeedback,
      strengths: cached.strengths,
      checklist: cached.checklist,
      demonstratedItems: cached.demonstratedItems,
      demonstratedKnowledgeItemIds: cached.demonstratedKnowledgeItemIds,
      corrections: cached.corrections,
      completedAt: (session.completedAt ?? session.updatedAt).toISOString(),
    };
  }

  private async resolveFinishConflict(
    userId: string,
    sessionId: string,
    fallbackMode: ConversationSessionMode,
  ): Promise<FinishConversationResponse> {
    const latest = await loadFullConversationSession(
      this.prisma,
      userId,
      sessionId,
    );
    if (latest) {
      const completed = this.buildCompletedResponse(
        latest,
        latest.mode ?? fallbackMode,
      );
      if (completed) {
        return completed;
      }
    }

    throw new ConflictException({
      code: 'SESSION_NOT_ACTIVE',
      message: '当前会话状态不可结束评估',
    });
  }
}
