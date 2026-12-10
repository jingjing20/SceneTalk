import {
  BadRequestException,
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
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  PracticeItemType,
  Prisma,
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
import { MasteryDerivationService } from './mastery-derivation.service';
import {
  classifyReviewPriority,
  ReviewPriorityReason,
} from './mastery-rules';
import { submitReviewAttemptSchema } from './review.dto';

const uuidSchema = z.string().uuid();
const REVIEW_PROMPT_CACHE_TTL_SECONDS = 60 * 60 * 24;

interface CachedReviewPromptPayload {
  itemType: PracticeItemType;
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

export interface ReviewSummaryResponse {
  dueCount: number;
  recentErrorCount: number;
  assistedCount: number;
  independentCount: number;
  retainedCount: number;
  totalKnowledgeCount: number;
  topDueItems: Array<{
    knowledgeItemId: string;
    expression: string;
    meaningZh: string;
    masteryState: KnowledgeMasteryState;
    priorityReason: ReviewPriorityReason;
  }>;
}

export interface ReviewQueueResponse {
  stats: {
    dueCount: number;
    assistedCount: number;
    independentCount: number;
    retainedCount: number;
  };
  dueItems: ReviewQueueItemDto[];
  masteredItems: ReviewQueueItemDto[];
}

export interface ReviewPromptResponse {
  knowledgeItemId: string;
  expression: string;
  meaningZh: string;
  masteryState: KnowledgeMasteryState;
  itemType: PracticeItemType;
  promptZh: string;
  partnerLineEn: string | null;
  hintKeywords: string[];
  hintPattern: string;
  referenceAnswerEn: string;
}

export interface ReviewAttemptResponse {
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
  createdAt: string;
}

interface StoredReviewFeedbackJson {
  overallFeedback?: string;
  naturalRewrite?: string;
  corrections?: ReviewCorrectionDto[];
  previousMasteryState?: KnowledgeMasteryState;
  newMasteryState?: KnowledgeMasteryState;
  nextReviewAt?: string | null;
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

  async getReviewSummary(userId: string): Promise<ReviewSummaryResponse> {
    const { dueItems, allItems } = await this.loadClassifiedItems(userId);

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

    return {
      dueCount: dueItems.length,
      recentErrorCount,
      assistedCount,
      independentCount,
      retainedCount,
      totalKnowledgeCount: allItems.length,
      topDueItems: dueItems.slice(0, 3).map((item) => ({
        knowledgeItemId: item.knowledgeItemId,
        expression: item.expression,
        meaningZh: item.meaningZh,
        masteryState: item.masteryState,
        priorityReason: item.priorityReason,
      })),
    };
  }

  async getReviewQueue(userId: string): Promise<ReviewQueueResponse> {
    const { dueItems, masteredItems, allItems } =
      await this.loadClassifiedItems(userId);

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

    return {
      stats: {
        dueCount: dueItems.length,
        assistedCount,
        independentCount,
        retainedCount,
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
          where: { userId },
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
      itemType: generated.itemType as PracticeItemType,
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

    const parsed = submitReviewAttemptSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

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

    const {
      itemType,
      promptZh,
      partnerLineEn,
      referenceAnswerEn,
      userAnswer,
      assistanceLevel,
      idempotencyKey,
    } = parsed.data;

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
      return this.mapStoredReviewAttempt(existing, item.masteryState, item.nextReviewAt);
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
        itemType: itemType as PracticeItemType,
        promptZh,
        partnerLineEn: partnerLineEn ?? null,
        referenceAnswerEn,
        assistanceLevel,
        userAnswer,
      });
    } catch (error) {
      throw this.mapAiError(error);
    }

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
            assistanceLevel: assistanceLevel as AssistanceLevel,
            userAnswer,
            outcome: evaluation.outcome as EvidenceOutcome,
            feedbackJson: {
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

        await tx.evidenceRecord.update({
          where: { id: createdEvidence.id },
          data: {
            feedbackJson: {
              overallFeedback: evaluation.overallFeedback,
              naturalRewrite: evaluation.naturalRewrite,
              corrections,
              previousMasteryState,
              newMasteryState,
              nextReviewAt: nextReviewAtIso,
            } as unknown as Prisma.InputJsonValue,
          },
        });

        return {
          evidence: createdEvidence,
          recomputed: {
            previousMasteryState,
            newMasteryState,
            nextReviewAt: nextReviewAtIso,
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
            latestItem?.masteryState ?? item.masteryState,
            latestItem?.nextReviewAt ?? item.nextReviewAt,
          );
        }
      }
      throw error;
    }

    await this.clearCachedReviewPrompt(userId, item.id);

    return {
      evidenceId: evidence.id,
      outcome: evidence.outcome,
      assistanceLevel: evidence.assistanceLevel,
      userAnswer: evidence.userAnswer,
      overallFeedback: evaluation.overallFeedback,
      naturalRewrite: evaluation.naturalRewrite,
      corrections,
      previousMasteryState: recomputed.previousMasteryState,
      newMasteryState: recomputed.newMasteryState,
      nextReviewAt: recomputed.nextReviewAt,
      createdAt: evidence.createdAt.toISOString(),
    };
  }

  private async loadClassifiedItems(userId: string) {
    const now = new Date();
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
            sourceType: {
              in: [EvidenceSourceType.practice, EvidenceSourceType.review],
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            outcome: true,
            assistanceLevel: true,
            createdAt: true,
          },
        },
        errorRecords: {
          where: { userId },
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

    const dueWithRank: Array<{
      rank: number;
      nextReviewMs: number;
      updatedMs: number;
      dto: ReviewQueueItemDto;
    }> = [];
    const masteredItems: ReviewQueueItemDto[] = [];

    for (const item of items) {
      const latestEv = item.evidenceRecords[0] ?? null;
      const latestErr = item.errorRecords[0] ?? null;

      const latestPassedCleanly =
        latestEv?.outcome === EvidenceOutcome.pass &&
        latestEv.assistanceLevel === AssistanceLevel.none;
      const errIsNewerThanLastCleanPass =
        latestErr !== null &&
        (!latestPassedCleanly ||
          latestErr.createdAt.getTime() > latestEv.createdAt.getTime());
      const hasUnresolvedError =
        (latestEv !== null &&
          (latestEv.outcome === EvidenceOutcome.fail ||
            latestEv.outcome === EvidenceOutcome.partial)) ||
        errIsNewerThanLastCleanPass;

      const classified = classifyReviewPriority({
        masteryState: item.masteryState,
        hasUnresolvedError,
        nextReviewAt: item.nextReviewAt,
        now,
      });

      if (!classified) {
        continue;
      }

      const dto: ReviewQueueItemDto = {
        knowledgeItemId: item.id,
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
      dueItems: dueWithRank.map((d) => d.dto),
      masteredItems,
    };
  }

  private mapStoredReviewAttempt(
    record: {
      id: string;
      outcome: EvidenceOutcome;
      assistanceLevel: AssistanceLevel;
      userAnswer: string;
      feedbackJson: unknown;
      createdAt: Date;
    },
    fallbackMasteryState: KnowledgeMasteryState,
    fallbackNextReviewAt: Date | null,
  ): ReviewAttemptResponse {
    const fb = (record.feedbackJson ?? {}) as StoredReviewFeedbackJson;
    return {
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
      select: { id: true },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Knowledge item not found',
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
        (parsed.itemType !== PracticeItemType.speaking_recall &&
          parsed.itemType !== PracticeItemType.listening_response)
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
