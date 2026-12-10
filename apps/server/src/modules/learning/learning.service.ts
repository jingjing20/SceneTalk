import { InjectQueue } from '@nestjs/bullmq';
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
  EvidenceOutcome,
  EvidenceSourceType,
  KnowledgeKind,
  KnowledgeMasteryState,
  LessonMaterialStatus,
  LessonProgressStatus,
  LessonSection,
  Prisma,
} from '@prisma/client';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { AiQuotaService } from '../../ai/ai-quota.service';
import {
  SpeechTranscriptionService,
  UploadedAudioFile,
} from '../../ai/speech-transcription.service';
import { isPrismaUniqueConstraintError } from '../../infra/prisma/prisma-errors';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import {
  generateMaterialSchema,
  shadowingCheckSchema,
  submitListeningCheckSchema,
  updateProgressSchema,
} from './learning.dto';
import { HydratedLessonMaterialContent } from './lesson-material.executor';
import {
  LESSON_MATERIAL_QUEUE,
  LessonMaterialJobPayload,
} from './lesson-material.queue';
import {
  ListeningOptionId,
  parseStoredListeningJson,
  PublicListeningIntentDto,
} from './listening.types';
import {
  compareShadowingTranscript,
  ShadowingTokenDto,
} from './shadowing-matcher';

const uuidSchema = z.string().uuid();

export interface LessonProgressDto {
  status: LessonProgressStatus;
  lastSection: LessonSection;
  checkedItemIds: string[];
  completedAt: string | null;
}

export interface LessonMaterialResponse {
  lesson: {
    id: string;
    scenarioId: string;
    title: string;
    summary: string;
    communicationTask: {
      id: string;
      goalDescription: string;
      successCriteria: string;
    } | null;
  };
  material: {
    id: string;
    version: number;
    status: LessonMaterialStatus;
    content: HydratedLessonMaterialContent | null;
    failureCode: string | null;
    failureMessage: string | null;
  } | null;
  progress: LessonProgressDto;
  nextLessonId: string | null;
}

export interface GenerateMaterialResult {
  materialId: string;
  version: number;
  status: LessonMaterialStatus;
  alreadyReady: boolean;
}

export interface ListeningCheckResponse {
  evidenceId: string;
  outcome: EvidenceOutcome;
  correctOptionId: ListeningOptionId;
  assistanceLevel: AssistanceLevel;
  previousMasteryState: KnowledgeMasteryState;
  newMasteryState: KnowledgeMasteryState;
  nextReviewAt: string | null;
}

export interface SubmitListeningCheckResult {
  alreadyExists: boolean;
  data: ListeningCheckResponse;
}

interface StoredListeningCheckFeedback {
  variantId?: string;
  variantText?: string;
  selectedOptionId?: ListeningOptionId;
  correctOptionId?: ListeningOptionId;
  previousMasteryState?: KnowledgeMasteryState;
  newMasteryState?: KnowledgeMasteryState;
  nextReviewAt?: string | null;
}

export interface ShadowingCheckResponse {
  targetText: string;
  transcript: string;
  durationMs: number | null;
  model: string;
  matchRatio: number;
  isCloseMatch: boolean;
  tokens: ShadowingTokenDto[];
  missingWords: string[];
  extraWords: string[];
}

@Injectable()
export class LearningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiQuota: AiQuotaService,
    private readonly speechTranscription: SpeechTranscriptionService,
    private readonly masteryDerivation: MasteryDerivationService,
    @InjectQueue(LESSON_MATERIAL_QUEUE)
    private readonly materialQueue: Queue<LessonMaterialJobPayload>,
  ) {}

  async getLessonMaterial(
    userId: string,
    lessonId: string,
  ): Promise<LessonMaterialResponse> {
    this.assertUuidOrNotFound(lessonId);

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
          },
        },
        communicationTask: true,
        materials: {
          orderBy: { version: 'desc' },
          take: 1,
        },
        progress: {
          where: { userId },
          take: 1,
        },
        conversationSessions: {
          where: {
            userId,
            mode: {
              in: [
                ConversationSessionMode.practice,
                ConversationSessionMode.lesson_exam,
              ],
            },
          },
          select: {
            mode: true,
            status: true,
            passed: true,
            completedAt: true,
          },
          orderBy: { completedAt: 'desc' },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    const siblingLessons = await this.prisma.lesson.findMany({
      where: {
        pathId: lesson.path.id,
        archivedAt: null,
      },
      orderBy: { sortOrder: 'asc' },
      select: { id: true },
    });

    const currentIndex = siblingLessons.findIndex((item) => item.id === lesson.id);
    const nextLessonId =
      currentIndex >= 0 && currentIndex + 1 < siblingLessons.length
        ? (siblingLessons[currentIndex + 1]?.id ?? null)
        : null;

    const latestMaterial = lesson.materials[0] ?? null;
    const progressRecord = lesson.progress[0] ?? null;
    const sessions = lesson.conversationSessions ?? [];
    const passedExam = sessions.find(
      (s) =>
        s.mode === ConversationSessionMode.lesson_exam &&
        s.status === ConversationSessionStatus.completed &&
        s.passed === true,
    );
    const hasActivity =
      sessions.length > 0 ||
      (progressRecord !== null &&
        progressRecord.status !== LessonProgressStatus.not_started);

    const derivedProgress = this.mapProgress(
      progressRecord,
      Boolean(passedExam),
      passedExam?.completedAt ?? null,
      hasActivity,
    );

    return {
      lesson: {
        id: lesson.id,
        scenarioId: lesson.path.scenarioId,
        title: lesson.title,
        summary: lesson.summary,
        communicationTask: lesson.communicationTask
          ? {
              id: lesson.communicationTask.id,
              goalDescription: lesson.communicationTask.goalDescription,
              successCriteria: lesson.communicationTask.successCriteria,
            }
          : null,
      },
      material: latestMaterial
        ? {
            id: latestMaterial.id,
            version: latestMaterial.version,
            status: latestMaterial.status,
            content:
              latestMaterial.status === LessonMaterialStatus.succeeded &&
              latestMaterial.contentJson
                ? this.sanitizeMaterialContent(
                    latestMaterial.contentJson as unknown as HydratedLessonMaterialContent,
                  )
                : null,
            failureCode: latestMaterial.failureCode,
            failureMessage: latestMaterial.failureMessage,
          }
        : null,
      progress: derivedProgress,
      nextLessonId,
    };
  }

  async generateMaterial(
    userId: string,
    lessonId: string,
    body: unknown,
  ): Promise<GenerateMaterialResult> {
    this.assertUuidOrNotFound(lessonId);

    const parsed = generateMaterialSchema.safeParse(body);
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
      select: { id: true },
    });
    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    const { idempotencyKey, forceRegenerate } = parsed.data;

    const existingByIdem = await this.prisma.lessonMaterial.findUnique({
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
        materialId: existingByIdem.id,
        version: existingByIdem.version,
        status: existingByIdem.status,
        alreadyReady: existingByIdem.status === LessonMaterialStatus.succeeded,
      };
    }

    const pendingMaterial = await this.prisma.lessonMaterial.findFirst({
      where: {
        lessonId,
        userId,
        status: LessonMaterialStatus.pending,
      },
    });
    if (pendingMaterial) {
      throw new ConflictException({
        code: 'GENERATION_IN_PROGRESS',
        message: 'Lesson material is already being generated',
      });
    }

    const latestMaterial = await this.prisma.lessonMaterial.findFirst({
      where: { lessonId, userId },
      orderBy: { version: 'desc' },
    });

    if (
      !forceRegenerate &&
      latestMaterial &&
      latestMaterial.status === LessonMaterialStatus.succeeded
    ) {
      return {
        materialId: latestMaterial.id,
        version: latestMaterial.version,
        status: latestMaterial.status,
        alreadyReady: true,
      };
    }

    await this.aiQuota.assertAndConsume();

    const created = await this.prisma.$transaction(async (tx) => {
      const concurrentPending = await tx.lessonMaterial.findFirst({
        where: { lessonId, userId, status: LessonMaterialStatus.pending },
      });
      if (concurrentPending) {
        throw new ConflictException({
          code: 'GENERATION_IN_PROGRESS',
          message: 'Lesson material is already being generated',
        });
      }

      const latest = await tx.lessonMaterial.findFirst({
        where: { lessonId, userId },
        orderBy: { version: 'desc' },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      const record = await tx.lessonMaterial.create({
        data: {
          lessonId,
          userId,
          version: nextVersion,
          idempotencyKey,
          status: LessonMaterialStatus.pending,
        },
      });

      return {
        materialId: record.id,
        version: record.version,
        status: record.status,
        alreadyReady: false,
      };
    });

    await this.enqueueMaterialJob(created.materialId);
    return created;
  }

  async updateProgress(
    userId: string,
    lessonId: string,
    body: unknown,
  ): Promise<LessonProgressDto> {
    this.assertUuidOrNotFound(lessonId);

    const parsed = updateProgressSchema.safeParse(body);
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
      select: { id: true },
    });
    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    const [existing, passedExam] = await Promise.all([
      this.prisma.lessonProgress.findUnique({
        where: {
          userId_lessonId: { userId, lessonId },
        },
      }),
      this.prisma.conversationSession.findFirst({
        where: {
          userId,
          lessonId,
          mode: ConversationSessionMode.lesson_exam,
          status: ConversationSessionStatus.completed,
          passed: true,
        },
        select: { completedAt: true },
        orderBy: { completedAt: 'desc' },
      }),
    ]);

    const examPassed = Boolean(passedExam);
    const requestedStatus = parsed.data.status as LessonProgressStatus | undefined;
    const nextStatus = examPassed
      ? LessonProgressStatus.completed
      : (requestedStatus ??
        (existing?.status === LessonProgressStatus.not_started
          ? LessonProgressStatus.in_progress
          : existing?.status === LessonProgressStatus.completed
            ? LessonProgressStatus.in_progress
            : existing?.status) ??
        LessonProgressStatus.in_progress);
    const nextSection =
      (parsed.data.lastSection as LessonSection | undefined) ??
      existing?.lastSection ??
      LessonSection.expressions;
    const nextCheckedIds =
      parsed.data.checkedItemIds !== undefined
        ? Array.from(new Set(parsed.data.checkedItemIds))
        : this.extractCheckedIds(existing?.checkedItemIdsJson);

    const completedAt = examPassed
      ? (passedExam?.completedAt ?? existing?.completedAt ?? new Date())
      : null;

    const saved = await this.prisma.$transaction(async (tx) => {
      const progress = await tx.lessonProgress.upsert({
        where: {
          userId_lessonId: { userId, lessonId },
        },
        create: {
          userId,
          lessonId,
          status: nextStatus,
          lastSection: nextSection,
          checkedItemIdsJson: nextCheckedIds as Prisma.InputJsonValue,
          completedAt,
        },
        update: {
          status: nextStatus,
          lastSection: nextSection,
          checkedItemIdsJson: nextCheckedIds as Prisma.InputJsonValue,
          completedAt,
        },
      });

      if (
        nextStatus === LessonProgressStatus.in_progress ||
        nextStatus === LessonProgressStatus.completed
      ) {
        const links = await tx.lessonKnowledgeItem.findMany({
          where: { lessonId },
          select: { knowledgeItemId: true },
        });
        const itemIds = links.map((link) => link.knowledgeItemId);
        if (itemIds.length > 0) {
          await tx.knowledgeItem.updateMany({
            where: {
              userId,
              id: { in: itemIds },
              masteryState: KnowledgeMasteryState.unseen,
            },
            data: {
              masteryState: KnowledgeMasteryState.exposed,
            },
          });
        }
      }

      return progress;
    });

    return this.mapProgress(
      saved,
      examPassed,
      passedExam?.completedAt ?? null,
      nextStatus !== LessonProgressStatus.not_started,
    );
  }

  async submitListeningCheck(
    userId: string,
    lessonId: string,
    body: unknown,
  ): Promise<SubmitListeningCheckResult> {
    this.assertUuidOrNotFound(lessonId);

    const parsed = submitListeningCheckSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const {
      knowledgeItemId,
      variantId,
      selectedOptionId,
      usedAssistance,
      idempotencyKey,
    } = parsed.data;

    const lesson = await this.prisma.lesson.findFirst({
      where: {
        id: lessonId,
        archivedAt: null,
        path: { userId, scenario: { archivedAt: null } },
      },
      select: { id: true },
    });
    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    const item = await this.prisma.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      select: {
        id: true,
        kind: true,
        meaningZh: true,
        listeningJson: true,
        masteryState: true,
        nextReviewAt: true,
        lessonLinks: {
          where: { lessonId },
          take: 1,
          select: { id: true },
        },
      },
    });
    if (!item || item.lessonLinks.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Listening intent not found in this lesson',
      });
    }

    if (item.kind !== KnowledgeKind.listening_intent) {
      throw new ConflictException({
        code: 'KNOWLEDGE_KIND_MISMATCH',
        message: '该知识点不是对方意图，无法提交听力理解作答',
      });
    }

    const listening = parseStoredListeningJson(item.listeningJson);
    if (!listening) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Listening intent data is incomplete',
      });
    }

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
          sourceType: EvidenceSourceType.practice,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      return {
        alreadyExists: true,
        data: this.mapStoredListeningCheck(
          existing,
          listening.correctOptionId,
          item.masteryState,
          item.nextReviewAt,
        ),
      };
    }

    const outcome =
      selectedOptionId === listening.correctOptionId
        ? EvidenceOutcome.pass
        : EvidenceOutcome.fail;
    const assistanceLevel = usedAssistance
      ? AssistanceLevel.hint
      : AssistanceLevel.none;
    const baseFeedback = {
      variantId: variant.id,
      variantText: variant.text,
      selectedOptionId,
      selectedOptionTextZh: selectedOption.textZh,
      correctOptionId: listening.correctOptionId,
      overallFeedback: `听到：「${variant.text}」`,
    };

    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        const createdEvidence = await tx.evidenceRecord.create({
          data: {
            userId,
            lessonId,
            knowledgeItemId: item.id,
            idempotencyKey,
            sourceType: EvidenceSourceType.practice,
            assistanceLevel,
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

        await tx.evidenceRecord.update({
          where: { id: createdEvidence.id },
          data: {
            feedbackJson: {
              ...baseFeedback,
              previousMasteryState,
              newMasteryState,
              nextReviewAt: nextReviewAtIso,
            } as unknown as Prisma.InputJsonValue,
          },
        });

        return {
          evidenceId: createdEvidence.id,
          outcome,
          correctOptionId: listening.correctOptionId,
          assistanceLevel,
          previousMasteryState,
          newMasteryState,
          nextReviewAt: nextReviewAtIso,
        };
      });

      return { alreadyExists: false, data: saved };
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        const persisted = await this.prisma.evidenceRecord.findUnique({
          where: {
            userId_knowledgeItemId_sourceType_idempotencyKey: {
              userId,
              knowledgeItemId: item.id,
              sourceType: EvidenceSourceType.practice,
              idempotencyKey,
            },
          },
        });
        if (persisted) {
          const latestItem = await this.prisma.knowledgeItem.findFirst({
            where: { id: item.id, userId },
            select: { masteryState: true, nextReviewAt: true },
          });
          return {
            alreadyExists: true,
            data: this.mapStoredListeningCheck(
              persisted,
              listening.correctOptionId,
              latestItem?.masteryState ?? item.masteryState,
              latestItem?.nextReviewAt ?? item.nextReviewAt,
            ),
          };
        }
      }
      throw error;
    }
  }

  private sanitizeMaterialContent(
    content: HydratedLessonMaterialContent,
  ): HydratedLessonMaterialContent {
    const sanitizedIntents: PublicListeningIntentDto[] =
      content.listeningIntents.map((intent) => ({
        knowledgeItemId: intent.knowledgeItemId,
        meaningZh: intent.meaningZh,
        usageNote: intent.usageNote,
        variants: intent.variants,
        options: intent.options,
        suggestedResponses: intent.suggestedResponses,
      }));
    return {
      ...content,
      listeningIntents: sanitizedIntents,
    };
  }

  private mapStoredListeningCheck(
    record: {
      id: string;
      outcome: EvidenceOutcome;
      assistanceLevel: AssistanceLevel;
      feedbackJson: unknown;
    },
    fallbackCorrectOptionId: ListeningOptionId,
    fallbackMasteryState: KnowledgeMasteryState,
    fallbackNextReviewAt: Date | null,
  ): ListeningCheckResponse {
    const fb = (record.feedbackJson ?? {}) as StoredListeningCheckFeedback;
    return {
      evidenceId: record.id,
      outcome: record.outcome,
      correctOptionId: fb.correctOptionId ?? fallbackCorrectOptionId,
      assistanceLevel: record.assistanceLevel,
      previousMasteryState: fb.previousMasteryState ?? fallbackMasteryState,
      newMasteryState: fb.newMasteryState ?? fallbackMasteryState,
      nextReviewAt:
        fb.nextReviewAt !== undefined
          ? fb.nextReviewAt
          : fallbackNextReviewAt
            ? fallbackNextReviewAt.toISOString()
            : null,
    };
  }

  private async enqueueMaterialJob(materialId: string): Promise<void> {
    try {
      await this.materialQueue.add(
        'generate-material',
        { materialId },
        {
          jobId: materialId,
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    } catch (error) {
      await this.prisma.lessonMaterial.update({
        where: { id: materialId },
        data: {
          status: LessonMaterialStatus.failed,
          failureCode: 'QUEUE_ENQUEUE_FAILED',
          failureMessage: '教材任务入队失败，请稍后重试',
        },
      });
      throw error;
    }
  }

  async checkShadowing(
    userId: string,
    lessonId: string,
    body: unknown,
    file: UploadedAudioFile | undefined,
  ): Promise<ShadowingCheckResponse> {
    this.assertUuidOrNotFound(lessonId);

    const parsed = shadowingCheckSchema.safeParse(body);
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
      select: { id: true },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Lesson not found',
      });
    }

    const transcription =
      await this.speechTranscription.transcribeUploadedAudio(file);
    const comparison = compareShadowingTranscript(
      parsed.data.targetText,
      transcription.transcript,
    );

    return {
      targetText: parsed.data.targetText,
      transcript: transcription.transcript,
      durationMs: transcription.durationMs,
      model: transcription.model,
      matchRatio: comparison.matchRatio,
      isCloseMatch: comparison.isCloseMatch,
      tokens: comparison.tokens,
      missingWords: comparison.missingWords,
      extraWords: comparison.extraWords,
    };
  }

  private assertUuidOrNotFound(id: string): void {
    if (!uuidSchema.safeParse(id).success) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Resource not found',
      });
    }
  }

  private mapProgress(
    record: {
      status: LessonProgressStatus;
      lastSection: LessonSection;
      checkedItemIdsJson: unknown;
      completedAt: Date | null;
    } | null,
    examPassed: boolean,
    examCompletedAt: Date | null,
    hasActivity: boolean,
  ): LessonProgressDto {
    const derivedStatus = examPassed
      ? LessonProgressStatus.completed
      : hasActivity
        ? LessonProgressStatus.in_progress
        : LessonProgressStatus.not_started;
    const derivedCompletedAt = examPassed
      ? (examCompletedAt ?? record?.completedAt ?? null)
      : null;

    if (!record) {
      return {
        status: derivedStatus,
        lastSection: LessonSection.expressions,
        checkedItemIds: [],
        completedAt: derivedCompletedAt ? derivedCompletedAt.toISOString() : null,
      };
    }

    return {
      status: derivedStatus,
      lastSection: record.lastSection,
      checkedItemIds: this.extractCheckedIds(record.checkedItemIdsJson),
      completedAt: derivedCompletedAt ? derivedCompletedAt.toISOString() : null,
    };
  }

  private extractCheckedIds(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
      return [];
    }
    return raw.filter((item): item is string => typeof item === 'string');
  }
}
