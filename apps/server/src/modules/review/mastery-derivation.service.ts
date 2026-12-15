import { Injectable } from '@nestjs/common';
import {
  EvidenceSourceType,
  KnowledgeMasteryState,
  LessonProgressStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  deriveKnowledgeMastery,
  DerivedKnowledgeMastery,
  MasteryEvent,
  resolveFirstRecallAt,
} from './mastery-rules';

export const masteryEvidenceSelect = {
  id: true,
  sourceType: true,
  reviewMode: true,
  targetDemonstrated: true,
  feedbackJson: true,
  assistanceLevel: true,
  outcome: true,
  createdAt: true,
} as const;

type MasteryEvidence = Prisma.EvidenceRecordGetPayload<{ select: typeof masteryEvidenceSelect }>;

export function toMasteryEvent({ feedbackJson, ...fields }: MasteryEvidence): MasteryEvent {
  return {
    ...fields,
    kind: 'evidence',
    targetVerificationFailed: readVerificationStatus(feedbackJson) === 'verification_failed',
  };
}

export function readVerificationStatus(json: Prisma.JsonValue): string | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  return typeof json.targetVerificationStatus === 'string' ? json.targetVerificationStatus : null;
}

export type PrismaTxClient = Prisma.TransactionClient | PrismaService;

export interface RecomputeMasteryResult {
  changed: boolean;
  promotionBlock: DerivedKnowledgeMastery['promotionBlock'];
  previousMasteryState: KnowledgeMasteryState;
  newMasteryState: KnowledgeMasteryState;
  previousNextReviewAt: Date | null;
  lastReviewedAt: Date | null;
  nextReviewAt: Date | null;
  scheduledIntervalHours: number | null;
}

@Injectable()
export class MasteryDerivationService {
  constructor(private readonly prisma: PrismaService) {}

  async recomputeKnowledgeItem(
    tx: PrismaTxClient,
    userId: string,
    knowledgeItemId: string,
    dryRun = false,
  ): Promise<RecomputeMasteryResult | null> {
    const item = await tx.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      select: {
        id: true,
        masteryState: true,
        lastReviewedAt: true,
        nextReviewAt: true,
        _count: {
          select: { lessonLinks: true },
        },
      },
    });

    if (!item) {
      return null;
    }

    const [evidences, convErrors, completedLessonLinks] = await Promise.all([
      tx.evidenceRecord.findMany({
        where: {
          userId,
          knowledgeItemId,
          sourceType: {
            in: [
              EvidenceSourceType.practice,
              EvidenceSourceType.review,
              EvidenceSourceType.conversation,
            ],
          },
        },
        select: masteryEvidenceSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      tx.errorRecord.findMany({
        where: {
          userId,
          knowledgeItemId,
          evidence: {
            sourceType: EvidenceSourceType.conversation,
            OR: [{ reviewMode: null }, { reviewMode: { not: 'drill' } }],
          },
        },
        select: {
          id: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      tx.lessonKnowledgeItem?.findMany
        ? tx.lessonKnowledgeItem.findMany({
            where: {
              knowledgeItemId,
              lesson: {
                progress: {
                  some: {
                    userId,
                    status: LessonProgressStatus.completed,
                    completedAt: { not: null },
                  },
                },
              },
            },
            select: {
              material: { select: { createdAt: true } },
              lesson: {
                select: {
                  progress: {
                    where: {
                      userId,
                      status: LessonProgressStatus.completed,
                      completedAt: { not: null },
                    },
                    select: { completedAt: true },
                    take: 1,
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const events: MasteryEvent[] = [
      ...evidences.map(toMasteryEvent),
      ...convErrors.map((err) => ({
        kind: 'conversation_error' as const,
        id: err.id,
        createdAt: err.createdAt,
      })),
    ];

    const firstRecallAt = resolveFirstRecallAt(
      completedLessonLinks.map((link) => ({
        lessonCompletedAt: link.lesson.progress[0]?.completedAt ?? null,
        materialCreatedAt: link.material.createdAt,
      })),
    );

    const hasExposure =
      item._count.lessonLinks > 0 ||
      item.masteryState !== KnowledgeMasteryState.unseen;
    const derived = deriveKnowledgeMastery({
      hasExposure,
      events,
      firstRecallAt,
    });

    const previousMasteryState = item.masteryState;
    const previousNextReviewAt = item.nextReviewAt;
    const { masteryState, lastReviewedAt, nextReviewAt } = derived;
    const changed = previousMasteryState !== masteryState ||
      item.lastReviewedAt?.getTime() !== lastReviewedAt?.getTime() ||
      previousNextReviewAt?.getTime() !== nextReviewAt?.getTime();
    if (changed && !dryRun) {
      await tx.knowledgeItem.update({
        where: { id: item.id, userId },
        data: { masteryState, lastReviewedAt, nextReviewAt },
      });
    }

    return {
      changed,
      promotionBlock: derived.promotionBlock,
      previousMasteryState,
      newMasteryState: derived.masteryState,
      previousNextReviewAt,
      lastReviewedAt: derived.lastReviewedAt,
      nextReviewAt: derived.nextReviewAt,
      scheduledIntervalHours: derived.scheduledIntervalHours,
    };
  }
}
