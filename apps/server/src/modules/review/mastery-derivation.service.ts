import { Injectable } from '@nestjs/common';
import {
  EvidenceSourceType,
  KnowledgeMasteryState,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { deriveKnowledgeMastery, MasteryEvent } from './mastery-rules';

export type PrismaTxClient = Prisma.TransactionClient | PrismaService;

export interface RecomputeMasteryResult {
  previousMasteryState: KnowledgeMasteryState;
  newMasteryState: KnowledgeMasteryState;
  lastReviewedAt: Date | null;
  nextReviewAt: Date | null;
}

@Injectable()
export class MasteryDerivationService {
  constructor(private readonly prisma: PrismaService) {}

  async recomputeKnowledgeItem(
    tx: PrismaTxClient,
    userId: string,
    knowledgeItemId: string,
  ): Promise<RecomputeMasteryResult | null> {
    const item = await tx.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      select: {
        id: true,
        masteryState: true,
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
        select: {
          id: true,
          sourceType: true,
          assistanceLevel: true,
          outcome: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      tx.errorRecord.findMany({
        where: {
          userId,
          knowledgeItemId,
          evidence: {
            sourceType: EvidenceSourceType.conversation,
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
      ...evidences.map((e) => ({
        kind: 'evidence' as const,
        id: e.id,
        sourceType: e.sourceType,
        assistanceLevel: e.assistanceLevel,
        outcome: e.outcome,
        createdAt: e.createdAt,
      })),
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

    await tx.knowledgeItem.update({
      where: { id: item.id },
      data: {
        masteryState: derived.masteryState,
        lastReviewedAt: derived.lastReviewedAt,
        nextReviewAt: derived.nextReviewAt,
      },
    });

    return {
      previousMasteryState: item.masteryState,
      newMasteryState: derived.masteryState,
      lastReviewedAt: derived.lastReviewedAt,
      nextReviewAt: derived.nextReviewAt,
    };
  }

  /**
   * Backfills historical I3/I4 evidence into mastery_state & next_review_at once
   * for items whose lastReviewedAt is still null despite having evidence/errors.
   */
  async syncUntrackedItemsForUser(userId: string): Promise<void> {
    const candidates = await this.prisma.knowledgeItem.findMany({
      where: {
        userId,
        lastReviewedAt: null,
        OR: [
          {
            evidenceRecords: {
              some: {
                userId,
                sourceType: {
                  in: [
                    EvidenceSourceType.practice,
                    EvidenceSourceType.review,
                    EvidenceSourceType.conversation,
                  ],
                },
              },
            },
          },
          {
            errorRecords: {
              some: {
                userId,
                evidence: {
                  sourceType: EvidenceSourceType.conversation,
                },
              },
            },
          },
        ],
      },
      select: { id: true },
    });

    for (const candidate of candidates) {
      await this.recomputeKnowledgeItem(this.prisma, userId, candidate.id);
    }
  }
}
