import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ErrorCategory,
  EvidenceOutcome,
  EvidenceSourceType,
  LessonMaterialStatus,
  PracticeItemType,
  PracticeSetStatus,
  Prisma,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { AiInvalidOutputError, AiTimeoutError } from '../../ai/ai-errors';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { PracticeEvaluatorService } from '../../ai/practice-evaluator.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import {
  PRACTICE_SET_QUEUE,
  PracticeSetJobPayload,
} from './practice-set.queue';
import { generatePracticeSchema, submitAttemptSchema } from './practice.dto';

const uuidSchema = z.string().uuid();

export interface PracticeCorrectionDto {
  category: ErrorCategory;
  originalSegment: string;
  suggestedSegment: string;
  reasonZh: string;
}

export interface PracticeAttemptResult {
  evidenceId: string;
  outcome: EvidenceOutcome;
  assistanceLevel: AssistanceLevel;
  userAnswer: string;
  overallFeedback: string;
  naturalRewrite: string;
  corrections: PracticeCorrectionDto[];
  createdAt: string;
}

export interface PracticeItemDto {
  id: string;
  knowledgeItemId: string | null;
  itemType: PracticeItemType;
  sortOrder: number;
  promptZh: string;
  partnerLineEn: string | null;
  hintKeywords: string[];
  hintPattern: string;
  referenceAnswerEn: string;
  latestAttempt: PracticeAttemptResult | null;
}

export interface LessonPracticeResponse {
  lesson: {
    id: string;
    title: string;
    communicationTask: {
      id: string;
      goalDescription: string;
      successCriteria: string;
    } | null;
  };
  hasMaterial: boolean;
  practiceSet: {
    id: string;
    version: number;
    status: PracticeSetStatus;
    failureCode: string | null;
    failureMessage: string | null;
    items: PracticeItemDto[];
  } | null;
}

export interface GeneratePracticeResult {
  practiceSetId: string;
  version: number;
  status: PracticeSetStatus;
  alreadyReady: boolean;
}

interface StoredFeedbackJson {
  overallFeedback?: string;
  naturalRewrite?: string;
  corrections?: PracticeCorrectionDto[];
}

@Injectable()
export class PracticeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly evaluator: PracticeEvaluatorService,
    private readonly masteryDerivation: MasteryDerivationService,
    @InjectQueue(PRACTICE_SET_QUEUE)
    private readonly practiceQueue: Queue<PracticeSetJobPayload>,
  ) {}

  async getLessonPractice(
    userId: string,
    lessonId: string,
  ): Promise<LessonPracticeResponse> {
    this.assertUuidOrNotFound(lessonId);

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        archivedAt: null,
        path: { userId, scenario: { archivedAt: null } },
      },
      include: {
        communicationTask: true,
        materials: {
          where: { status: LessonMaterialStatus.succeeded },
          take: 1,
          select: { id: true },
        },
        practiceSets: {
          where: { userId },
          orderBy: { version: 'desc' },
          take: 1,
          include: {
            items: {
              orderBy: { sortOrder: 'asc' },
              include: {
                evidenceRecords: {
                  where: { userId },
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                },
              },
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

    const latestSet = lesson.practiceSets[0] ?? null;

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
      hasMaterial: lesson.materials.length > 0,
      practiceSet: latestSet
        ? {
            id: latestSet.id,
            version: latestSet.version,
            status: latestSet.status,
            failureCode: latestSet.failureCode,
            failureMessage: latestSet.failureMessage,
            items: latestSet.items.map((item) => {
              const latestEvidence = item.evidenceRecords[0] ?? null;
              return {
                id: item.id,
                knowledgeItemId: item.knowledgeItemId,
                itemType: item.itemType,
                sortOrder: item.sortOrder,
                promptZh: item.promptZh,
                partnerLineEn: item.partnerLineEn,
                hintKeywords: Array.isArray(item.hintKeywordsJson)
                  ? item.hintKeywordsJson.filter(
                      (k): k is string => typeof k === 'string',
                    )
                  : [],
                hintPattern: item.hintPattern,
                referenceAnswerEn: item.referenceAnswerEn,
                latestAttempt: latestEvidence
                  ? this.mapEvidenceToAttempt(latestEvidence)
                  : null,
              };
            }),
          }
        : null,
    };
  }

  async generatePracticeSet(
    userId: string,
    lessonId: string,
    body: unknown,
  ): Promise<GeneratePracticeResult> {
    this.assertUuidOrNotFound(lessonId);

    const parsed = generatePracticeSchema.safeParse(body);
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
        materials: {
          where: { status: LessonMaterialStatus.succeeded },
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    if (lesson.materials.length === 0) {
      throw new ConflictException({
        code: 'MATERIAL_NOT_READY',
        message: '请先生成本课教材，再开始主动练习',
      });
    }

    const { idempotencyKey, forceRegenerate } = parsed.data;

    const existingByIdem = await this.prisma.practiceSet.findUnique({
      where: {
        userId_lessonId_idempotencyKey: {
          userId,
          lessonId,
          idempotencyKey,
        },
      },
    });
    if (existingByIdem) {
      return {
        practiceSetId: existingByIdem.id,
        version: existingByIdem.version,
        status: existingByIdem.status,
        alreadyReady: existingByIdem.status === PracticeSetStatus.succeeded,
      };
    }

    const pendingSet = await this.prisma.practiceSet.findFirst({
      where: { lessonId, userId, status: PracticeSetStatus.pending },
    });
    if (pendingSet) {
      throw new ConflictException({
        code: 'GENERATION_IN_PROGRESS',
        message: '练习题集正在生成中，请稍候',
      });
    }

    const latestSet = await this.prisma.practiceSet.findFirst({
      where: { lessonId, userId },
      orderBy: { version: 'desc' },
    });

    if (
      !forceRegenerate &&
      latestSet &&
      latestSet.status === PracticeSetStatus.succeeded
    ) {
      return {
        practiceSetId: latestSet.id,
        version: latestSet.version,
        status: latestSet.status,
        alreadyReady: true,
      };
    }

    await this.aiQuota.assertAndConsume();

    const created = await this.prisma.$transaction(async (tx) => {
      const concurrentPending = await tx.practiceSet.findFirst({
        where: { lessonId, userId, status: PracticeSetStatus.pending },
      });
      if (concurrentPending) {
        throw new ConflictException({
          code: 'GENERATION_IN_PROGRESS',
          message: '练习题集正在生成中，请稍候',
        });
      }

      const latest = await tx.practiceSet.findFirst({
        where: { lessonId, userId },
        orderBy: { version: 'desc' },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      const record = await tx.practiceSet.create({
        data: {
          lessonId,
          userId,
          version: nextVersion,
          idempotencyKey,
          status: PracticeSetStatus.pending,
        },
      });

      return {
        practiceSetId: record.id,
        version: record.version,
        status: record.status,
        alreadyReady: false,
      };
    });

    await this.enqueuePracticeJob(created.practiceSetId);
    return created;
  }

  async submitAttempt(
    userId: string,
    itemId: string,
    body: unknown,
  ): Promise<PracticeAttemptResult> {
    this.assertUuidOrNotFound(itemId);

    const parsed = submitAttemptSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const item = await this.prisma.practiceItem.findFirst({
      where: {
        id: itemId,
        practiceSet: { userId },
      },
      include: {
        practiceSet: {
          include: {
            lesson: {
              include: {
                communicationTask: true,
              },
            },
            user: {
              include: {
                profile: true,
              },
            },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Practice item not found',
      });
    }

    const { userAnswer, assistanceLevel, idempotencyKey } = parsed.data;

    const existingEvidence = await this.prisma.evidenceRecord.findUnique({
      where: {
        userId_practiceItemId_idempotencyKey: {
          userId,
          practiceItemId: item.id,
          idempotencyKey,
        },
      },
    });
    if (existingEvidence) {
      return this.mapEvidenceToAttempt(existingEvidence);
    }

    await this.aiQuota.assertAndConsume();

    let evaluation;
    try {
      evaluation = await this.evaluator.evaluate({
        selfAssessedLevel:
          item.practiceSet.user.profile?.selfAssessedLevel ?? 'beginner',
        lessonTitle: item.practiceSet.lesson.title,
        goalDescription:
          item.practiceSet.lesson.communicationTask?.goalDescription ?? null,
        itemType: item.itemType,
        promptZh: item.promptZh,
        partnerLineEn: item.partnerLineEn,
        referenceAnswerEn: item.referenceAnswerEn,
        assistanceLevel,
        userAnswer,
      });
    } catch (error) {
      if (error instanceof AiTimeoutError) {
        throw new HttpException(
          { code: 'AI_TIMEOUT', message: '评测超时，请直接重试提交' },
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      if (error instanceof AiInvalidOutputError) {
        throw new HttpException(
          { code: 'AI_INVALID_OUTPUT', message: '评测结果不符合规范，请重试' },
          HttpStatus.BAD_GATEWAY,
        );
      }
      throw new HttpException(
        { code: 'AI_PROVIDER_ERROR', message: 'AI 评测服务暂时不可用，请重试' },
        HttpStatus.BAD_GATEWAY,
      );
    }

    const feedbackPayload: StoredFeedbackJson = {
      overallFeedback: evaluation.overallFeedback,
      naturalRewrite: evaluation.naturalRewrite,
      corrections: evaluation.corrections.map((c) => ({
        category: c.category as ErrorCategory,
        originalSegment: c.originalSegment,
        suggestedSegment: c.suggestedSegment,
        reasonZh: c.reasonZh,
      })),
    };

    const createdEvidence = await this.prisma.$transaction(async (tx) => {
      const evidence = await tx.evidenceRecord.create({
        data: {
          userId,
          lessonId: item.practiceSet.lessonId,
          communicationTaskId:
            item.practiceSet.lesson.communicationTask?.id ?? null,
          knowledgeItemId: item.knowledgeItemId,
          practiceItemId: item.id,
          idempotencyKey,
          sourceType: EvidenceSourceType.practice,
          assistanceLevel: assistanceLevel as AssistanceLevel,
          userAnswer,
          outcome: evaluation.outcome as EvidenceOutcome,
          feedbackJson: feedbackPayload as unknown as Prisma.InputJsonValue,
        },
      });

      for (const correction of evaluation.corrections) {
        await tx.errorRecord.create({
          data: {
            userId,
            evidenceId: evidence.id,
            lessonId: item.practiceSet.lessonId,
            knowledgeItemId: item.knowledgeItemId,
            errorCategory: correction.category as ErrorCategory,
            wrongText: correction.originalSegment,
            correctedText: correction.suggestedSegment,
            reasonZh: correction.reasonZh,
          },
        });
      }

      if (item.knowledgeItemId) {
        await this.masteryDerivation.recomputeKnowledgeItem(
          tx,
          userId,
          item.knowledgeItemId,
        );
      }

      return evidence;
    });

    return this.mapEvidenceToAttempt(createdEvidence);
  }

  private async enqueuePracticeJob(practiceSetId: string): Promise<void> {
    try {
      await this.practiceQueue.add(
        'generate-practice-set',
        { practiceSetId },
        {
          jobId: practiceSetId,
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    } catch (error) {
      await this.prisma.practiceSet.update({
        where: { id: practiceSetId },
        data: {
          status: PracticeSetStatus.failed,
          failureCode: 'QUEUE_ENQUEUE_FAILED',
          failureMessage: '出题任务入队失败，请稍后重试',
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

  private mapEvidenceToAttempt(record: {
    id: string;
    outcome: EvidenceOutcome;
    assistanceLevel: AssistanceLevel;
    userAnswer: string;
    feedbackJson: unknown;
    createdAt: Date;
  }): PracticeAttemptResult {
    const feedback = (record.feedbackJson ?? {}) as StoredFeedbackJson;
    const corrections = Array.isArray(feedback.corrections)
      ? feedback.corrections
      : [];

    return {
      evidenceId: record.id,
      outcome: record.outcome,
      assistanceLevel: record.assistanceLevel,
      userAnswer: record.userAnswer,
      overallFeedback: feedback.overallFeedback ?? '',
      naturalRewrite: feedback.naturalRewrite ?? '',
      corrections,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
