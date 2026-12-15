import { classifyTarget, VerificationStatus } from '../learning/target-verification';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  LearningPathStatus,
  LessonProgressStatus,
  LessonSection,
  Prisma,
  ReviewMode,
} from '@prisma/client';
import { z } from 'zod';
import { AiInvalidOutputError, AiTimeoutError } from '../../ai/ai-errors';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { PracticeEvaluatorService } from '../../ai/practice-evaluator.service';
import { ReviewPromptGeneratorService } from '../../ai/review-prompt-generator.service';
import {
  SpeechTranscriptionResponse,
  SpeechTranscriptionService,
  UploadedAudioFile,
} from '../../ai/speech-transcription.service';
import { isPrismaUniqueConstraintError } from '../../infra/prisma/prisma-errors';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';
import {
  ListeningOption,
  ListeningOptionId,
  ListeningSuggestedResponse,
  ListeningVariant,
  parseStoredListeningJson,
  selectReviewListeningVariant,
  StoredListeningJson,
} from '../learning/listening.types';
import { DEFAULT_DAILY_REVIEW_LIMIT } from '../profile/profile.service';
import { MasteryDerivationService, masteryEvidenceSelect, toMasteryEvent } from './mastery-derivation.service';
import {
  classifyReviewPriority,
  computeStreakDays,
  DerivedKnowledgeMastery,
  getLocalDayRangeUtc,
  hasUnresolvedError,
  ReviewPriorityReason,
  selectDailyReviewSession,
} from './mastery-rules';
import {
  reviewTzQuerySchema,
  submitListeningReviewAttemptSchema,
  submitReviewAttemptSchema,
} from './review.dto';

const nonDrill = {
  OR: [{ reviewMode: null }, { reviewMode: { not: ReviewMode.drill } }],
};

// Filter before take: 1 so neutral answers cannot hide an earlier decision.
// PostgreSQL returns SQL NULL for missing JSON paths in historical evidence.
const changesErrorState: Prisma.EvidenceRecordWhereInput = {
  OR: [
    { outcome: { in: ['partial', 'fail'] } },
    {
      outcome: 'pass',
      assistanceLevel: 'none',
      AND: [
        { OR: [{ sourceType: { not: 'review' } }, { reviewMode: 'blind' }] },
        { OR: [{ targetDemonstrated: true }, { targetDemonstrated: null }] },
        { OR: [
          { feedbackJson: { path: ['targetVerificationStatus'], equals: Prisma.DbNull } },
          { feedbackJson: { path: ['targetVerificationStatus'], not: 'verification_failed' } },
        ] },
      ],
    },
  ],
};

function promotionFeedback(block: DerivedKnowledgeMastery['promotionBlock'] | undefined) {
  if (block === 'recent_drill') {
    return '刚做过强化练习，本次计为巩固，间隔后再独立复验。';
  }
  if (block === 'early') {
    return '尚未达到晋升间隔，本次保持等级并重新起算复验时间。';
  }
  return '';
}

function effectiveAssistance(mode: ReviewMode | null, level: AssistanceLevel) {
  return mode === 'drill' && level === 'none' ? 'hint' : level;
}

const uuidSchema = z.string().uuid();
const REVIEW_PROMPT_CACHE_TTL_SECONDS = 60 * 60 * 24;
const STREAK_LOOKBACK_DAYS = 365;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ReviewExpressionItemType = 'speaking_recall' | 'listening_response';

interface CachedReviewPromptPayload {
  itemType: ReviewExpressionItemType;
  promptZh: string;
  partnerLineEn: string | null;
  hintKeywords: string[];
  hintPattern: string;
  referenceAnswerEn: string;
}

export interface ReviewCorrectionDto {
  category: ErrorCategory;
  originalSegment: string;
  suggestedSegment: string;
  reasonZh: string;
}

export interface ReviewQueueItemDto {
  knowledgeItemId: string;
  kind: KnowledgeKind;
  expression: string;
  meaningZh: string;
  usageSlot: KnowledgeUsageSlot;
  usageNote: string;
  masteryState: KnowledgeMasteryState;
  priorityReason: ReviewPriorityReason;
  sourceLessonTitle: string | null;
  latestError: {
    category: ErrorCategory;
    wrongText: string;
    correctedText: string;
    reasonZh: string;
  } | null;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
}

export interface DailyProgressSummaryDto {
  dailyReviewLimit: number;
  completedReviewCountToday: number;
  remainingReviewCountToday: number;
  dailyReviewGoalMet: boolean;
  streakDays: number;
}

export interface ContinueLessonDto {
  scenarioId: string;
  scenarioTitle: string;
  lessonId: string;
  lessonTitle: string;
  lastSection: LessonSection;
  progressStatus: LessonProgressStatus;
  lessonOrder: number;
  totalLessons: number;
}

export interface DailyReviewPlanDto {
  dailyLimit: number;
  completedTodayCount: number;
  remainingLimit: number;
  totalDueCount: number;
  goalMet: boolean;
  sessionItemIds: string[];
}

export interface ReviewSummaryResponse {
  dueCount: number;
  recentErrorCount: number;
  dueBreakdown: {
    recentErrorCount: number;
    needsIndependentCount: number;
    scheduledDueCount: number;
    firstRecallCount: number;
  };
  assistedCount: number;
  independentCount: number;
  retainedCount: number;
  totalKnowledgeCount: number;
  topDueItems: Array<{
    knowledgeItemId: string;
    kind: KnowledgeKind;
    expression: string;
    meaningZh: string;
    masteryState: KnowledgeMasteryState;
    priorityReason: ReviewPriorityReason;
  }>;
  dailyProgress: DailyProgressSummaryDto;
  continueLesson: ContinueLessonDto | null;
}

export interface ReviewQueueResponse {
  stats: {
    dueCount: number;
    assistedCount: number;
    independentCount: number;
    retainedCount: number;
  };
  dailyPlan: DailyReviewPlanDto;
  dueItems: ReviewQueueItemDto[];
  masteredItems: ReviewQueueItemDto[];
}

export interface ExpressionReviewPromptResponse {
  knowledgeItemId: string;
  expression: string;
  meaningZh: string;
  masteryState: KnowledgeMasteryState;
  itemType: ReviewExpressionItemType;
  promptZh: string;
  partnerLineEn: string | null;
  hintKeywords: string[];
  hintPattern: string;
  referenceAnswerEn: string;
}

export interface ListeningReviewPromptResponse {
  itemType: 'listening_comprehension';
  knowledgeItemId: string;
  masteryState: KnowledgeMasteryState;
  variantId: string;
  variantText: string;
  options: ListeningOption[];
}

export type ReviewPromptResponse =
  | ExpressionReviewPromptResponse
  | ListeningReviewPromptResponse;

export interface ReviewAttemptResponse {
  reviewMode: ReviewMode | null;
  targetDemonstrated: boolean | null;
  targetVerificationStatus: VerificationStatus;
  targetExpression: string;
  matchedUserSegment: string | null;
  evidenceId: string;
  outcome: EvidenceOutcome;
  assistanceLevel: AssistanceLevel;
  userAnswer: string;
  overallFeedback: string;
  naturalRewrite: string;
  corrections: ReviewCorrectionDto[];
  previousMasteryState: KnowledgeMasteryState;
  newMasteryState: KnowledgeMasteryState;
  nextReviewAt: string | null;
  scheduledIntervalHours: number | null;
  createdAt: string;
  correctOptionId?: ListeningOptionId;
  meaningZh?: string;
  usageNote?: string;
  variants?: ListeningVariant[];
  suggestedResponses?: ListeningSuggestedResponse[];
}

interface StoredReviewFeedbackJson {
  targetVerificationStatus?: VerificationStatus;
  matchedUserSegment?: string | null;
  overallFeedback?: string;
  naturalRewrite?: string;
  corrections?: ReviewCorrectionDto[];
  previousMasteryState?: KnowledgeMasteryState;
  newMasteryState?: KnowledgeMasteryState;
  nextReviewAt?: string | null;
  scheduledIntervalHours?: number | null;
  correctOptionId?: ListeningOptionId;
}

@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly promptGenerator: ReviewPromptGeneratorService,
    private readonly evaluator: PracticeEvaluatorService,
    private readonly masteryDerivation: MasteryDerivationService,
    private readonly speechTranscription: SpeechTranscriptionService,
    private readonly redis: RedisService,
  ) {}

  async getReviewSummary(
    userId: string,
    rawTzOffsetMinutes?: unknown,
  ): Promise<ReviewSummaryResponse> {
    const tzOffsetMinutes = this.parseTzOffsetMinutes(rawTzOffsetMinutes);
    const now = new Date();

    const [{ dueItems, allItems }, dailyStats, streakDays, continueLesson] =
      await Promise.all([
        this.loadClassifiedItems(userId, now),
        this.loadDailyReviewStats(userId, now, tzOffsetMinutes),
        this.loadStreakDays(userId, now, tzOffsetMinutes),
        this.loadContinueLesson(userId),
      ]);

    let assistedCount = 0;
    let independentCount = 0;
    let retainedCount = 0;
    for (const item of allItems) {
      if (item.masteryState === KnowledgeMasteryState.assisted) assistedCount += 1;
      if (item.masteryState === KnowledgeMasteryState.independent) {
        independentCount += 1;
      }
      if (item.masteryState === KnowledgeMasteryState.retained) retainedCount += 1;
    }

    const recentErrorCount = dueItems.filter(
      (i) => i.priorityReason === 'recent_error',
    ).length;

    const remainingReviewCountToday = Math.max(
      0,
      dailyStats.dailyReviewLimit - dailyStats.completedReviewCountToday,
    );
    const dailyReviewGoalMet =
      dailyStats.completedReviewCountToday >= dailyStats.dailyReviewLimit ||
      dueItems.length === 0;

    return {
      dueCount: dueItems.length,
      recentErrorCount,
      dueBreakdown: {
        recentErrorCount,
        needsIndependentCount: dueItems.filter(i => i.priorityReason === 'needs_independent').length,
        scheduledDueCount: dueItems.filter(i => i.priorityReason === 'scheduled_due').length,
        firstRecallCount: dueItems.filter(i => i.priorityReason === 'first_recall').length,
      },
      assistedCount,
      independentCount,
      retainedCount,
      totalKnowledgeCount: allItems.length,
      topDueItems: dueItems.slice(0, 3).map((item) => ({
        knowledgeItemId: item.knowledgeItemId,
        kind: item.kind,
        expression: item.expression,
        meaningZh: item.meaningZh,
        masteryState: item.masteryState,
        priorityReason: item.priorityReason,
      })),
      dailyProgress: {
        dailyReviewLimit: dailyStats.dailyReviewLimit,
        completedReviewCountToday: dailyStats.completedReviewCountToday,
        remainingReviewCountToday,
        dailyReviewGoalMet,
        streakDays,
      },
      continueLesson,
    };
  }

  async getReviewQueue(
    userId: string,
    rawTzOffsetMinutes?: unknown,
  ): Promise<ReviewQueueResponse> {
    const tzOffsetMinutes = this.parseTzOffsetMinutes(rawTzOffsetMinutes);
    const now = new Date();

    const [{ dueItems, dueEntries, masteredItems, allItems }, dailyStats] =
      await Promise.all([
        this.loadClassifiedItems(userId, now),
        this.loadDailyReviewStats(userId, now, tzOffsetMinutes),
      ]);

    let assistedCount = 0;
    let independentCount = 0;
    let retainedCount = 0;
    for (const item of allItems) {
      if (item.masteryState === KnowledgeMasteryState.assisted) assistedCount += 1;
      if (item.masteryState === KnowledgeMasteryState.independent) {
        independentCount += 1;
      }
      if (item.masteryState === KnowledgeMasteryState.retained) retainedCount += 1;
    }

    const remainingLimit = Math.max(
      0,
      dailyStats.dailyReviewLimit - dailyStats.completedReviewCountToday,
    );
    const goalMet =
      dailyStats.completedReviewCountToday >= dailyStats.dailyReviewLimit ||
      dueItems.length === 0;
    const batchSize =
      remainingLimit > 0 ? remainingLimit : dailyStats.dailyReviewLimit;
    const sessionItemIds = selectDailyReviewSession(
      dueEntries.map((entry) => ({
        knowledgeItemId: entry.dto.knowledgeItemId,
        kind: entry.dto.kind,
        priorityRank: entry.rank,
      })),
      batchSize,
    );

    return {
      stats: {
        dueCount: dueItems.length,
        assistedCount,
        independentCount,
        retainedCount,
      },
      dailyPlan: {
        dailyLimit: dailyStats.dailyReviewLimit,
        completedTodayCount: dailyStats.completedReviewCountToday,
        remainingLimit,
        totalDueCount: dueItems.length,
        goalMet,
        sessionItemIds,
      },
      dueItems,
      masteredItems,
    };
  }

  async generateReviewPrompt(
    userId: string,
    knowledgeItemId: string,
  ): Promise<ReviewPromptResponse> {
    this.assertUuidOrNotFound(knowledgeItemId);

    const item = await this.prisma.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      include: {
        user: { include: { profile: true } },
        lessonLinks: {
          orderBy: { id: 'desc' },
          take: 1,
          include: {
            lesson: { select: { title: true } },
          },
        },
        errorRecords: {
          where: { userId, evidence: nonDrill },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Knowledge item not found',
      });
    }

    if (item.kind === KnowledgeKind.listening_intent) {
      const listening = parseStoredListeningJson(item.listeningJson);
      if (!listening) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Listening intent data is incomplete',
        });
      }

      const recentEvidences = await this.prisma.evidenceRecord.findMany({
        where: {
          userId,
          knowledgeItemId: item.id,
          sourceType: {
            in: [EvidenceSourceType.practice, EvidenceSourceType.review],
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: {
          feedbackJson: true,
          createdAt: true,
        },
      });

      const chosen = selectReviewListeningVariant(
        listening.variants,
        recentEvidences,
      );

      return {
        itemType: 'listening_comprehension',
        knowledgeItemId: item.id,
        masteryState: item.masteryState,
        variantId: chosen.id,
        variantText: chosen.text,
        options: listening.options,
      };
    }

    const cached = await this.getCachedReviewPrompt(userId, item.id);
    if (cached) {
      return {
        knowledgeItemId: item.id,
        expression: item.expression,
        meaningZh: item.meaningZh,
        masteryState: item.masteryState,
        itemType: cached.itemType,
        promptZh: cached.promptZh,
        partnerLineEn: cached.partnerLineEn,
        hintKeywords: cached.hintKeywords,
        hintPattern: cached.hintPattern,
        referenceAnswerEn: cached.referenceAnswerEn,
      };
    }

    await this.aiQuota.assertAndConsume();

    const latestErr = item.errorRecords[0] ?? null;
    let generated;
    try {
      generated = await this.promptGenerator.generate({
        selfAssessedLevel:
          item.user.profile?.selfAssessedLevel ?? 'beginner',
        expression: item.expression,
        usageSlot: item.usageSlot,
        meaningZh: item.meaningZh,
        usageNote: item.usageNote,
        exampleEn: item.exampleEn,
        sourceLessonTitle: item.lessonLinks[0]?.lesson.title ?? null,
        latestError: latestErr
          ? {
              wrongText: latestErr.wrongText,
              correctedText: latestErr.correctedText,
              reasonZh: latestErr.reasonZh,
            }
          : null,
      });
    } catch (error) {
      throw this.mapAiError(error);
    }

    const promptPayload: CachedReviewPromptPayload = {
      itemType: generated.itemType as ReviewExpressionItemType,
      promptZh: generated.promptZh,
      partnerLineEn: generated.partnerLineEn,
      hintKeywords: generated.hintKeywords,
      hintPattern: generated.hintPattern,
      referenceAnswerEn: generated.referenceAnswerEn,
    };

    await this.setCachedReviewPrompt(userId, item.id, promptPayload);

    return {
      knowledgeItemId: item.id,
      expression: item.expression,
      meaningZh: item.meaningZh,
      masteryState: item.masteryState,
      ...promptPayload,
    };
  }

  async submitReviewAttempt(
    userId: string,
    knowledgeItemId: string,
    body: unknown,
  ): Promise<ReviewAttemptResponse> {
    this.assertUuidOrNotFound(knowledgeItemId);

    const isListeningChoicePayload =
      body !== null &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      (body as Record<string, unknown>).answerType === 'listening_choice';

    const item = await this.prisma.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      include: {
        user: { include: { profile: true } },
        lessonLinks: {
          orderBy: { id: 'desc' },
          take: 1,
          include: {
            lesson: {
              select: {
                id: true,
                title: true,
                communicationTask: {
                  select: { id: true, goalDescription: true },
                },
              },
            },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Knowledge item not found',
      });
    }

    const itemKind = item.kind ?? KnowledgeKind.expression;
    if (
      itemKind === KnowledgeKind.expression &&
      isListeningChoicePayload
    ) {
      throw new ConflictException({
        code: 'KNOWLEDGE_KIND_MISMATCH',
        message: '主动表达条目不能提交听力选择作答',
      });
    }
    if (
      itemKind === KnowledgeKind.listening_intent &&
      !isListeningChoicePayload
    ) {
      throw new ConflictException({
        code: 'KNOWLEDGE_KIND_MISMATCH',
        message: '对方意图条目必须提交听力选择作答',
      });
    }

    if (itemKind === KnowledgeKind.listening_intent) {
      return this.submitListeningReviewAttempt(userId, item, body);
    }

    const parsed = submitReviewAttemptSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const {
      itemType,
      promptZh,
      partnerLineEn,
      referenceAnswerEn,
      userAnswer,
      reviewMode = null,
      idempotencyKey,
    } = parsed.data;
    const assistanceLevel = effectiveAssistance(reviewMode, parsed.data.assistanceLevel);

    const existing = await this.prisma.evidenceRecord.findUnique({
      where: {
        userId_knowledgeItemId_sourceType_idempotencyKey: {
          userId,
          knowledgeItemId: item.id,
          sourceType: EvidenceSourceType.review,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      return this.mapStoredReviewAttempt(existing, item.expression, item.masteryState, item.nextReviewAt);
    }

    await this.aiQuota.assertAndConsume();

    const linkedLesson = item.lessonLinks[0]?.lesson ?? null;
    let evaluation;
    try {
      evaluation = await this.evaluator.evaluate({
        selfAssessedLevel:
          item.user.profile?.selfAssessedLevel ?? 'beginner',
        lessonTitle: linkedLesson?.title ?? item.expression,
        goalDescription:
          linkedLesson?.communicationTask?.goalDescription ?? null,
        targetExpression: item.expression,
        targetUsageSlot: item.usageSlot,
        itemType: itemType as ReviewExpressionItemType,
        promptZh,
        partnerLineEn: partnerLineEn ?? null,
        referenceAnswerEn,
        assistanceLevel,
        userAnswer,
      });
    } catch (error) {
      throw this.mapAiError(error);
    }

    const verification = classifyTarget(item, userAnswer, evaluation);
    const corrections: ReviewCorrectionDto[] = evaluation.corrections.map((c) => ({
      category: c.category as ErrorCategory,
      originalSegment: c.originalSegment,
      suggestedSegment: c.suggestedSegment,
      reasonZh: c.reasonZh,
    }));

    let evidence;
    let recomputed;
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        const createdEvidence = await tx.evidenceRecord.create({
          data: {
            userId,
            lessonId: linkedLesson?.id ?? null,
            communicationTaskId: linkedLesson?.communicationTask?.id ?? null,
            knowledgeItemId: item.id,
            idempotencyKey,
            sourceType: EvidenceSourceType.review,
            reviewMode,
            targetDemonstrated: verification.targetDemonstrated,
            assistanceLevel,
            userAnswer,
            outcome: evaluation.outcome as EvidenceOutcome,
            feedbackJson: {
              targetVerificationStatus: verification.targetVerificationStatus,
              matchedUserSegment: verification.matchedUserSegment,
              overallFeedback: evaluation.overallFeedback,
              naturalRewrite: evaluation.naturalRewrite,
              corrections,
            } as unknown as Prisma.InputJsonValue,
          },
        });

        for (const corr of corrections) {
          await tx.errorRecord.create({
            data: {
              userId,
              evidenceId: createdEvidence.id,
              lessonId: linkedLesson?.id ?? null,
              knowledgeItemId: item.id,
              errorCategory: corr.category,
              wrongText: corr.originalSegment,
              correctedText: corr.suggestedSegment,
              reasonZh: corr.reasonZh,
            },
          });
        }

        const masteryUpdate =
          await this.masteryDerivation.recomputeKnowledgeItem(
            tx,
            userId,
            item.id,
          );

        const previousMasteryState =
          masteryUpdate?.previousMasteryState ?? item.masteryState;
        const newMasteryState =
          masteryUpdate?.newMasteryState ?? item.masteryState;
        const nextReviewAtIso = masteryUpdate?.nextReviewAt
          ? masteryUpdate.nextReviewAt.toISOString()
          : null;
        const scheduledIntervalHours =
          masteryUpdate?.scheduledIntervalHours ?? null;

        const feedback = [
          promotionFeedback(masteryUpdate?.promotionBlock),
          evaluation.overallFeedback,
        ].filter(Boolean).join('\n');

        await tx.evidenceRecord.update({
          where: { id: createdEvidence.id },
          data: {
            feedbackJson: {
              targetVerificationStatus: verification.targetVerificationStatus,
              matchedUserSegment: verification.matchedUserSegment,
              overallFeedback: feedback,
              naturalRewrite: evaluation.naturalRewrite,
              corrections,
              previousMasteryState,
              newMasteryState,
              nextReviewAt: nextReviewAtIso,
              scheduledIntervalHours,
            } as unknown as Prisma.InputJsonValue,
          },
        });

        return {
          evidence: createdEvidence,
          recomputed: {
            overallFeedback: feedback,
            previousMasteryState,
            newMasteryState,
            nextReviewAt: nextReviewAtIso,
            scheduledIntervalHours,
          },
        };
      });
      evidence = saved.evidence;
      recomputed = saved.recomputed;
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        const persisted = await this.prisma.evidenceRecord.findUnique({
          where: {
            userId_knowledgeItemId_sourceType_idempotencyKey: {
              userId,
              knowledgeItemId: item.id,
              sourceType: EvidenceSourceType.review,
              idempotencyKey,
            },
          },
        });
        if (persisted) {
          const latestItem = await this.prisma.knowledgeItem.findFirst({
            where: { id: item.id, userId },
            select: { masteryState: true, nextReviewAt: true },
          });
          return this.mapStoredReviewAttempt(
            persisted,
            item.expression,
            latestItem?.masteryState ?? item.masteryState,
            latestItem?.nextReviewAt ?? item.nextReviewAt,
          );
        }
      }
      throw error;
    }

    await this.clearCachedReviewPrompt(userId, item.id);

    return {
      reviewMode,
      ...verification,
      targetExpression: item.expression,
      evidenceId: evidence.id,
      outcome: evidence.outcome,
      assistanceLevel: evidence.assistanceLevel,
      userAnswer: evidence.userAnswer,
      overallFeedback: recomputed.overallFeedback,
      naturalRewrite: evaluation.naturalRewrite,
      corrections,
      previousMasteryState: recomputed.previousMasteryState,
      newMasteryState: recomputed.newMasteryState,
      nextReviewAt: recomputed.nextReviewAt,
      scheduledIntervalHours: recomputed.scheduledIntervalHours,
      createdAt: evidence.createdAt.toISOString(),
    };
  }

  private async loadClassifiedItems(userId: string, now: Date = new Date()) {
    const items = await this.prisma.knowledgeItem.findMany({
      where: { userId },
      include: {
        lessonLinks: {
          orderBy: { id: 'desc' },
          take: 1,
          include: {
            lesson: { select: { title: true } },
          },
        },
        evidenceRecords: {
          where: {
            userId,
            ...nonDrill,
            sourceType: { in: ['practice', 'review', 'conversation'] },
            AND: [changesErrorState],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: masteryEvidenceSelect,
        },
        errorRecords: {
          where: { userId, evidence: nonDrill },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            errorCategory: true,
            wrongText: true,
            correctedText: true,
            reasonZh: true,
            createdAt: true,
          },
        },
      },
    });

    // Conversation corrections point to a session, not an item-level attempt.
    // Keep them independent of the last correction shown on the card.
    const conversationErrors = await this.prisma.errorRecord.findMany({
      where: {
        userId,
        knowledgeItemId: { not: null },
        evidence: { ...nonDrill, sourceType: 'conversation' },
      },
      distinct: ['knowledgeItemId'],
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { knowledgeItemId: true, id: true, createdAt: true },
    });
    const lastConversationError = new Map(conversationErrors.map(e => [e.knowledgeItemId, e]));

    const dueWithRank: Array<{
      rank: number;
      nextReviewMs: number;
      updatedMs: number;
      dto: ReviewQueueItemDto;
    }> = [];
    const masteredItems: ReviewQueueItemDto[] = [];

    for (const item of items) {
      const latestErr = item.errorRecords[0] ?? null;
      const events = item.evidenceRecords.map(toMasteryEvent);
      const correction = lastConversationError.get(item.id);
      if (correction) {
        events.push({ kind: 'conversation_error', id: correction.id, createdAt: correction.createdAt });
      }

      const classified = classifyReviewPriority({
        masteryState: item.masteryState,
        hasUnresolvedError: hasUnresolvedError(events),
        nextReviewAt: item.nextReviewAt,
        now,
      });

      if (!classified) {
        continue;
      }

      const dto: ReviewQueueItemDto = {
        knowledgeItemId: item.id,
        kind: item.kind ?? KnowledgeKind.expression,
        expression: item.expression,
        meaningZh: item.meaningZh,
        usageSlot: item.usageSlot,
        usageNote: item.usageNote,
        masteryState: item.masteryState,
        priorityReason: classified.reason,
        sourceLessonTitle: item.lessonLinks[0]?.lesson.title ?? null,
        latestError: latestErr
          ? {
              category: latestErr.errorCategory,
              wrongText: latestErr.wrongText,
              correctedText: latestErr.correctedText,
              reasonZh: latestErr.reasonZh,
            }
          : null,
        lastReviewedAt: item.lastReviewedAt
          ? item.lastReviewedAt.toISOString()
          : null,
        nextReviewAt: item.nextReviewAt ? item.nextReviewAt.toISOString() : null,
      };

      if (classified.isDue) {
        dueWithRank.push({
          rank: classified.priorityRank,
          nextReviewMs: item.nextReviewAt?.getTime() ?? 0,
          updatedMs: item.updatedAt.getTime(),
          dto,
        });
      } else {
        masteredItems.push(dto);
      }
    }

    dueWithRank.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.nextReviewMs !== b.nextReviewMs) return a.nextReviewMs - b.nextReviewMs;
      return a.updatedMs - b.updatedMs;
    });

    return {
      allItems: items,
      dueEntries: dueWithRank,
      dueItems: dueWithRank.map((d) => d.dto),
      masteredItems,
    };
  }

  private parseTzOffsetMinutes(raw?: unknown): number {
    const parsed = reviewTzQuerySchema.safeParse({ tzOffsetMinutes: raw });
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'tzOffsetMinutes must be an integer between -720 and 840',
      });
    }
    return parsed.data.tzOffsetMinutes;
  }

  private async loadDailyReviewStats(
    userId: string,
    now: Date,
    tzOffsetMinutes: number,
  ): Promise<{ dailyReviewLimit: number; completedReviewCountToday: number }> {
    const { startUtc, endUtc } = getLocalDayRangeUtc(now, tzOffsetMinutes);
    const [profile, todayEvidences] = await Promise.all([
      this.prisma.userProfile.findUnique({
        where: { userId },
        select: { dailyReviewLimit: true },
      }),
      this.prisma.evidenceRecord.findMany({
        where: {
          userId,
          sourceType: EvidenceSourceType.review,
          reviewMode: 'blind',
          knowledgeItemId: { not: null },
          createdAt: { gte: startUtc, lt: endUtc },
        },
        select: { knowledgeItemId: true },
      }),
    ]);

    const distinctIds = new Set<string>();
    for (const ev of todayEvidences) {
      if (ev.knowledgeItemId) {
        distinctIds.add(ev.knowledgeItemId);
      }
    }

    return {
      dailyReviewLimit: profile?.dailyReviewLimit ?? DEFAULT_DAILY_REVIEW_LIMIT,
      completedReviewCountToday: distinctIds.size,
    };
  }

  private async loadStreakDays(
    userId: string,
    now: Date,
    tzOffsetMinutes: number,
  ): Promise<number> {
    const lookbackStart = new Date(
      now.getTime() - STREAK_LOOKBACK_DAYS * MS_PER_DAY,
    );
    const [evidences, completedLessons] = await Promise.all([
      this.prisma.evidenceRecord.findMany({
        where: {
          userId,
          createdAt: { gte: lookbackStart },
        },
        select: { createdAt: true },
      }),
      this.prisma.lessonProgress.findMany({
        where: {
          userId,
          completedAt: { gte: lookbackStart },
        },
        select: { completedAt: true },
      }),
    ]);

    const activeDates: Date[] = [];
    for (const ev of evidences) {
      activeDates.push(ev.createdAt);
    }
    for (const lp of completedLessons) {
      if (lp.completedAt) {
        activeDates.push(lp.completedAt);
      }
    }

    return computeStreakDays(activeDates, now, tzOffsetMinutes);
  }

  private async loadContinueLesson(
    userId: string,
  ): Promise<ContinueLessonDto | null> {
    const scenarios = await this.prisma.scenario.findMany({
      where: { userId, archivedAt: null },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        paths: {
          where: { status: LearningPathStatus.succeeded },
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            lessons: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                title: true,
                sortOrder: true,
                progress: {
                  where: { userId },
                  take: 1,
                  select: {
                    status: true,
                    lastSection: true,
                    updatedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    let bestInProgress: { updatedMs: number; dto: ContinueLessonDto } | null =
      null;
    let bestNotStarted: { activityMs: number; dto: ContinueLessonDto } | null =
      null;

    for (const scenario of scenarios) {
      const candidate = this.extractScenarioContinueCandidate(scenario);
      if (
        candidate.inProgress &&
        (!bestInProgress ||
          candidate.inProgress.updatedMs > bestInProgress.updatedMs)
      ) {
        bestInProgress = candidate.inProgress;
      }
      if (
        candidate.notStarted &&
        (!bestNotStarted ||
          candidate.notStarted.activityMs > bestNotStarted.activityMs)
      ) {
        bestNotStarted = candidate.notStarted;
      }
    }

    return bestInProgress?.dto ?? bestNotStarted?.dto ?? null;
  }

  private extractScenarioContinueCandidate(scenario: {
    id: string;
    title: string;
    updatedAt: Date;
    paths: Array<{
      lessons: Array<{
        id: string;
        title: string;
        progress: Array<{
          status: LessonProgressStatus;
          lastSection: LessonSection;
          updatedAt: Date;
        }>;
      }>;
    }>;
  }): {
    inProgress: { updatedMs: number; dto: ContinueLessonDto } | null;
    notStarted: { activityMs: number; dto: ContinueLessonDto } | null;
  } {
    const lessons = scenario.paths[0]?.lessons ?? [];
    if (lessons.length === 0) {
      return { inProgress: null, notStarted: null };
    }

    let scenarioActivityMs = scenario.updatedAt.getTime();
    let inProgress: { updatedMs: number; dto: ContinueLessonDto } | null = null;
    let firstNotStarted: ContinueLessonDto | null = null;

    for (let i = 0; i < lessons.length; i += 1) {
      const lesson = lessons[i]!;
      const progress = lesson.progress[0] ?? null;
      const progressUpdatedMs = progress?.updatedAt.getTime() ?? 0;
      if (progressUpdatedMs > scenarioActivityMs) {
        scenarioActivityMs = progressUpdatedMs;
      }

      const status = progress?.status ?? LessonProgressStatus.not_started;
      if (
        status === LessonProgressStatus.in_progress &&
        progress &&
        (!inProgress || progressUpdatedMs > inProgress.updatedMs)
      ) {
        inProgress = {
          updatedMs: progressUpdatedMs,
          dto: {
            scenarioId: scenario.id,
            scenarioTitle: scenario.title,
            lessonId: lesson.id,
            lessonTitle: lesson.title,
            lastSection: progress.lastSection,
            progressStatus: status,
            lessonOrder: i + 1,
            totalLessons: lessons.length,
          },
        };
      } else if (
        status === LessonProgressStatus.not_started &&
        !firstNotStarted
      ) {
        firstNotStarted = {
          scenarioId: scenario.id,
          scenarioTitle: scenario.title,
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          lastSection: progress?.lastSection ?? LessonSection.expressions,
          progressStatus: LessonProgressStatus.not_started,
          lessonOrder: i + 1,
          totalLessons: lessons.length,
        };
      }
    }

    return {
      inProgress,
      notStarted: firstNotStarted
        ? { activityMs: scenarioActivityMs, dto: firstNotStarted }
        : null,
    };
  }

  private async submitListeningReviewAttempt(
    userId: string,
    item: {
      id: string;
      expression: string;
      meaningZh: string;
      usageNote: string;
      listeningJson: Prisma.JsonValue;
      masteryState: KnowledgeMasteryState;
      nextReviewAt: Date | null;
      lessonLinks: Array<{
        lesson: {
          id: string;
          communicationTask: { id: string } | null;
        };
      }>;
    },
    body: unknown,
  ): Promise<ReviewAttemptResponse> {
    const parsed = submitListeningReviewAttemptSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const listening = parseStoredListeningJson(item.listeningJson);
    if (!listening) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Listening intent data is incomplete',
      });
    }

    const { variantId, selectedOptionId, reviewMode = null, idempotencyKey } =
      parsed.data;

    const variant = listening.variants.find((v) => v.id === variantId);
    if (!variant) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `Invalid variantId: ${variantId}`,
      });
    }

    const selectedOption = listening.options.find(
      (opt) => opt.id === selectedOptionId,
    );
    if (!selectedOption) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `Invalid selectedOptionId: ${selectedOptionId}`,
      });
    }

    const existing = await this.prisma.evidenceRecord.findUnique({
      where: {
        userId_knowledgeItemId_sourceType_idempotencyKey: {
          userId,
          knowledgeItemId: item.id,
          sourceType: EvidenceSourceType.review,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      return this.mapStoredListeningReviewAttempt(
        existing,
        item,
        listening,
      );
    }

    const outcome =
      selectedOptionId === listening.correctOptionId
        ? EvidenceOutcome.pass
        : EvidenceOutcome.fail;
    const assistanceLevel = effectiveAssistance(reviewMode, parsed.data.assistanceLevel);
    const overallFeedback =
      outcome === EvidenceOutcome.pass
        ? '听懂了对方的意思，试着用自己的话回应。'
        : '对照原文和其他说法，再听一遍。';
    const linkedLesson = item.lessonLinks[0]?.lesson ?? null;

    const baseFeedback = {
      targetVerificationStatus: 'not_applicable',
      variantId: variant.id,
      variantText: variant.text,
      selectedOptionId,
      selectedOptionTextZh: selectedOption.textZh,
      correctOptionId: listening.correctOptionId,
      overallFeedback,
      naturalRewrite: '',
      corrections: [] as ReviewCorrectionDto[],
    };

    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        const createdEvidence = await tx.evidenceRecord.create({
          data: {
            userId,
            lessonId: linkedLesson?.id ?? null,
            communicationTaskId: linkedLesson?.communicationTask?.id ?? null,
            knowledgeItemId: item.id,
            idempotencyKey,
            sourceType: EvidenceSourceType.review,
            assistanceLevel,
            reviewMode,
            targetDemonstrated: null,
            userAnswer: selectedOption.textZh,
            outcome,
            feedbackJson: baseFeedback as unknown as Prisma.InputJsonValue,
          },
        });

        const masteryUpdate =
          await this.masteryDerivation.recomputeKnowledgeItem(
            tx,
            userId,
            item.id,
          );

        const previousMasteryState =
          masteryUpdate?.previousMasteryState ?? item.masteryState;
        const newMasteryState =
          masteryUpdate?.newMasteryState ?? item.masteryState;
        const nextReviewAtIso = masteryUpdate?.nextReviewAt
          ? masteryUpdate.nextReviewAt.toISOString()
          : null;
        const scheduledIntervalHours =
          masteryUpdate?.scheduledIntervalHours ?? null;

        const feedback = promotionFeedback(masteryUpdate?.promotionBlock) || overallFeedback;
        await tx.evidenceRecord.update({
          where: { id: createdEvidence.id },
          data: {
            feedbackJson: {
              ...baseFeedback,
              overallFeedback: feedback,
              previousMasteryState,
              newMasteryState,
              nextReviewAt: nextReviewAtIso,
              scheduledIntervalHours,
            } as unknown as Prisma.InputJsonValue,
          },
        });

        return {
          evidence: createdEvidence,
          overallFeedback: feedback,
          previousMasteryState,
          newMasteryState,
          nextReviewAt: nextReviewAtIso,
          scheduledIntervalHours,
        };
      });

      return {
        reviewMode,
        targetDemonstrated: null,
        targetVerificationStatus: 'not_applicable',
        targetExpression: item.expression,
        matchedUserSegment: null,
        evidenceId: saved.evidence.id,
        outcome: saved.evidence.outcome,
        assistanceLevel: saved.evidence.assistanceLevel,
        userAnswer: saved.evidence.userAnswer,
        overallFeedback: saved.overallFeedback,
        naturalRewrite: '',
        corrections: [],
        previousMasteryState: saved.previousMasteryState,
        newMasteryState: saved.newMasteryState,
        nextReviewAt: saved.nextReviewAt,
        scheduledIntervalHours: saved.scheduledIntervalHours,
        createdAt: saved.evidence.createdAt.toISOString(),
        correctOptionId: listening.correctOptionId,
        meaningZh: item.meaningZh,
        usageNote: item.usageNote,
        variants: listening.variants,
        suggestedResponses: listening.suggestedResponses,
      };
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        const persisted = await this.prisma.evidenceRecord.findUnique({
          where: {
            userId_knowledgeItemId_sourceType_idempotencyKey: {
              userId,
              knowledgeItemId: item.id,
              sourceType: EvidenceSourceType.review,
              idempotencyKey,
            },
          },
        });
        if (persisted) {
          const latestItem = await this.prisma.knowledgeItem.findFirst({
            where: { id: item.id, userId },
            select: { masteryState: true, nextReviewAt: true },
          });
          return this.mapStoredListeningReviewAttempt(
            persisted,
            {
              ...item,
              masteryState: latestItem?.masteryState ?? item.masteryState,
              nextReviewAt: latestItem?.nextReviewAt ?? item.nextReviewAt,
            },
            listening,
          );
        }
      }
      throw error;
    }
  }

  private mapStoredListeningReviewAttempt(
    record: {
      id: string;
      outcome: EvidenceOutcome;
      assistanceLevel: AssistanceLevel;
      userAnswer: string;
      feedbackJson: unknown;
      reviewMode: ReviewMode | null;
      targetDemonstrated: boolean | null;
      createdAt: Date;
    },
    item: {
      expression: string;
      meaningZh: string;
      usageNote: string;
      masteryState: KnowledgeMasteryState;
      nextReviewAt: Date | null;
    },
    listening: StoredListeningJson,
  ): ReviewAttemptResponse {
    const base = this.mapStoredReviewAttempt(
      record,
      item.expression,
      item.masteryState,
      item.nextReviewAt,
    );
    const fb = (record.feedbackJson ?? {}) as StoredReviewFeedbackJson;
    return {
      ...base,
      correctOptionId: fb.correctOptionId ?? listening.correctOptionId,
      meaningZh: item.meaningZh,
      usageNote: item.usageNote,
      variants: listening.variants,
      suggestedResponses: listening.suggestedResponses,
    };
  }

  private mapStoredReviewAttempt(
    record: {
      id: string;
      outcome: EvidenceOutcome;
      assistanceLevel: AssistanceLevel;
      userAnswer: string;
      feedbackJson: unknown;
      reviewMode: ReviewMode | null;
      targetDemonstrated: boolean | null;
      createdAt: Date;
    },
    targetExpression: string,
    fallbackMasteryState: KnowledgeMasteryState,
    fallbackNextReviewAt: Date | null,
  ): ReviewAttemptResponse {
    const fb = (record.feedbackJson ?? {}) as StoredReviewFeedbackJson;
    return {
      reviewMode: record.reviewMode ?? null,
      targetExpression,
      targetDemonstrated: record.targetDemonstrated ?? null,
      targetVerificationStatus: fb.targetVerificationStatus ?? 'not_applicable',
      matchedUserSegment: fb.matchedUserSegment ?? null,
      evidenceId: record.id,
      outcome: record.outcome,
      assistanceLevel: record.assistanceLevel,
      userAnswer: record.userAnswer,
      overallFeedback: fb.overallFeedback ?? '',
      naturalRewrite: fb.naturalRewrite ?? '',
      corrections: Array.isArray(fb.corrections) ? fb.corrections : [],
      previousMasteryState: fb.previousMasteryState ?? fallbackMasteryState,
      newMasteryState: fb.newMasteryState ?? fallbackMasteryState,
      nextReviewAt:
        fb.nextReviewAt !== undefined
          ? fb.nextReviewAt
          : fallbackNextReviewAt
            ? fallbackNextReviewAt.toISOString()
            : null,
      scheduledIntervalHours:
        typeof fb.scheduledIntervalHours === 'number'
          ? fb.scheduledIntervalHours
          : null,
      createdAt: record.createdAt.toISOString(),
    };
  }

  async transcribeReviewAudio(
    userId: string,
    knowledgeItemId: string,
    file: UploadedAudioFile | undefined,
  ): Promise<SpeechTranscriptionResponse> {
    this.assertUuidOrNotFound(knowledgeItemId);

    const item = await this.prisma.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      select: { id: true, kind: true },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Knowledge item not found',
      });
    }

    if (item.kind === KnowledgeKind.listening_intent) {
      throw new ConflictException({
        code: 'KNOWLEDGE_KIND_MISMATCH',
        message: '对方意图不走语音转写流程',
      });
    }

    return this.speechTranscription.transcribeUploadedAudio(file);
  }

  private mapAiError(error: unknown): HttpException {
    if (error instanceof AiTimeoutError) {
      return new HttpException(
        { code: 'AI_TIMEOUT', message: '复习请求超时，请直接重试' },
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
      { code: 'AI_PROVIDER_ERROR', message: 'AI 复习服务暂时不可用，请重试' },
      HttpStatus.BAD_GATEWAY,
    );
  }

  private reviewPromptCacheKey(userId: string, knowledgeItemId: string): string {
    return `scenetalk:review:prompt:${userId}:${knowledgeItemId}`;
  }

  private async getCachedReviewPrompt(
    userId: string,
    knowledgeItemId: string,
  ): Promise<CachedReviewPromptPayload | null> {
    try {
      const client = this.redis.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }
      const raw = await client.get(
        this.reviewPromptCacheKey(userId, knowledgeItemId),
      );
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as Partial<CachedReviewPromptPayload>;
      if (
        !parsed ||
        typeof parsed.promptZh !== 'string' ||
        typeof parsed.referenceAnswerEn !== 'string' ||
        !Array.isArray(parsed.hintKeywords) ||
        typeof parsed.hintPattern !== 'string' ||
        (parsed.itemType !== 'speaking_recall' &&
          parsed.itemType !== 'listening_response')
      ) {
        return null;
      }
      return {
        itemType: parsed.itemType,
        promptZh: parsed.promptZh,
        partnerLineEn:
          typeof parsed.partnerLineEn === 'string' ? parsed.partnerLineEn : null,
        hintKeywords: parsed.hintKeywords.filter(
          (item): item is string => typeof item === 'string',
        ),
        hintPattern: parsed.hintPattern,
        referenceAnswerEn: parsed.referenceAnswerEn,
      };
    } catch (error) {
      this.logger.warn(
        `Failed to read review prompt cache: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  private async setCachedReviewPrompt(
    userId: string,
    knowledgeItemId: string,
    payload: CachedReviewPromptPayload,
  ): Promise<void> {
    try {
      const client = this.redis.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.set(
        this.reviewPromptCacheKey(userId, knowledgeItemId),
        JSON.stringify(payload),
        'EX',
        REVIEW_PROMPT_CACHE_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to write review prompt cache: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  private async clearCachedReviewPrompt(
    userId: string,
    knowledgeItemId: string,
  ): Promise<void> {
    try {
      const client = this.redis.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.del(this.reviewPromptCacheKey(userId, knowledgeItemId));
    } catch (error) {
      this.logger.warn(
        `Failed to clear review prompt cache: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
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
}
