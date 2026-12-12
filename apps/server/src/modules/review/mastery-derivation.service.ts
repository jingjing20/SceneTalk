import { Injectable } from '@nestjs/common';
import {
  EvidenceSourceType,
  KnowledgeMasteryState,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { deriveKnowledgeMastery, DerivedKnowledgeMastery, MasteryEvent } from './mastery-rules';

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

    const [evidences, convErrors] = await Promise.all([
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
    ]);

    const events: MasteryEvent[] = [
      ...evidences.map(toMasteryEvent),
      ...convErrors.map((err) => ({
        kind: 'conversation_error' as const,
        id: err.id,
        createdAt: err.createdAt,
      })),
    ];

    const hasExposure =
      item._count.lessonLinks > 0 ||
      item.masteryState !== KnowledgeMasteryState.unseen;
    const derived = deriveKnowledgeMastery({ hasExposure, events });

    const { masteryState, lastReviewedAt, nextReviewAt } = derived;
    const changed = item.masteryState !== masteryState ||
      item.lastReviewedAt?.getTime() !== lastReviewedAt?.getTime() ||
      item.nextReviewAt?.getTime() !== nextReviewAt?.getTime();
    if (changed && !dryRun) {
      await tx.knowledgeItem.update({
        where: { id: item.id, userId },
        data: { masteryState, lastReviewedAt, nextReviewAt },
      });
    }

    return {
      changed,
      promotionBlock: derived.promotionBlock,
      previousMasteryState: item.masteryState,
      newMasteryState: derived.masteryState,
      lastReviewedAt: derived.lastReviewedAt,
      nextReviewAt: derived.nextReviewAt,
      scheduledIntervalHours: derived.scheduledIntervalHours,
    };
  }
}
