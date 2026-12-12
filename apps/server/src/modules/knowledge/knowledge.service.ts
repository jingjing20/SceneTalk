import { readVerificationStatus } from '../review/mastery-derivation.service';
import {
  BadRequestException,
  Injectable,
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
  Prisma,
} from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  ListeningSuggestedResponse,
  ListeningVariant,
  parseStoredListeningJson,
} from '../learning/listening.types';
import {
  listKnowledgeErrorsQuerySchema,
  listKnowledgeItemsQuerySchema,
} from './knowledge.dto';

const uuidSchema = z.string().uuid();
const DETAIL_EVIDENCE_LIMIT = 20;
const DETAIL_ERROR_LIMIT = 30;

export interface KnowledgeSummaryDto {
  totalCount: number;
  unseenCount: number;
  exposedCount: number;
  assistedCount: number;
  independentCount: number;
  retainedCount: number;
  totalErrorCount: number;
}

export interface KnowledgeListItemDto {
  knowledgeItemId: string;
  kind: KnowledgeKind;
  expression: string;
  meaningZh: string;
  usageSlot: KnowledgeUsageSlot;
  usageNote: string;
  exampleEn: string;
  exampleZh: string;
  masteryState: KnowledgeMasteryState;
  sourceScenarioTitle: string | null;
  sourceLessonTitle: string | null;
  evidenceCount: number;
  errorCount: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
}

export interface KnowledgeScenarioOptionDto {
  scenarioId: string;
  scenarioTitle: string;
  scenarioArchived: boolean;
}

export interface KnowledgeListResponse {
  summary: KnowledgeSummaryDto;
  scenarios: KnowledgeScenarioOptionDto[];
  total: number;
  hasMore: boolean;
  items: KnowledgeListItemDto[];
}

export interface KnowledgeSourceDto {
  lessonId: string;
  lessonTitle: string;
  scenarioId: string;
  scenarioTitle: string;
  scenarioArchived: boolean;
}

export interface KnowledgeEvidenceDto {
  reviewMode: 'blind' | 'drill' | null;
  targetDemonstrated: boolean | null;
  targetVerificationStatus: string | null;
  evidenceId: string;
  sourceType: EvidenceSourceType;
  assistanceLevel: AssistanceLevel;
  outcome: EvidenceOutcome;
  userAnswer: string;
  overallFeedback: string | null;
  naturalRewrite: string | null;
  lessonTitle: string | null;
  createdAt: string;
}

export interface KnowledgeDetailErrorDto {
  errorId: string;
  errorCategory: ErrorCategory;
  wrongText: string;
  correctedText: string;
  reasonZh: string;
  sourceType: EvidenceSourceType;
  lessonTitle: string | null;
  createdAt: string;
}

export interface KnowledgeDetailResponse {
  knowledgeItemId: string;
  kind: KnowledgeKind;
  expression: string;
  meaningZh: string;
  usageSlot: KnowledgeUsageSlot;
  usageNote: string;
  exampleEn: string;
  exampleZh: string;
  variants?: ListeningVariant[];
  suggestedResponses?: ListeningSuggestedResponse[];
  masteryState: KnowledgeMasteryState;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  sources: KnowledgeSourceDto[];
  evidences: KnowledgeEvidenceDto[];
  errors: KnowledgeDetailErrorDto[];
}

export interface ErrorCategoryCountsDto {
  total: number;
  grammar: number;
  word_choice: number;
  chinglish: number;
  missing_info: number;
  tone: number;
}

export interface KnowledgeErrorItemDto {
  errorId: string;
  errorCategory: ErrorCategory;
  wrongText: string;
  correctedText: string;
  reasonZh: string;
  sourceType: EvidenceSourceType;
  sourceScenarioTitle: string | null;
  sourceLessonTitle: string | null;
  knowledgeItemId: string | null;
  knowledgeExpression: string | null;
  knowledgeMasteryState: KnowledgeMasteryState | null;
  createdAt: string;
}

export interface KnowledgeErrorListResponse {
  categoryCounts: ErrorCategoryCountsDto;
  scenarios: KnowledgeScenarioOptionDto[];
  total: number;
  hasMore: boolean;
  items: KnowledgeErrorItemDto[];
}

@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  async listItems(
    userId: string,
    rawQuery: unknown,
  ): Promise<KnowledgeListResponse> {
    const parsed = listKnowledgeItemsQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const { q, scenarioId, kind, masteryState, limit, offset } = parsed.data;
    const scopeWhere: Prisma.KnowledgeItemWhereInput = {
      userId,
      ...(scenarioId ? buildItemScenarioFilter(scenarioId) : {}),
      ...(kind ? { kind } : {}),
    };
    const where: Prisma.KnowledgeItemWhereInput = {
      ...scopeWhere,
      ...(masteryState ? { masteryState } : {}),
      ...(q
        ? {
            OR: [
              { expression: { contains: q, mode: 'insensitive' } },
              { meaningZh: { contains: q, mode: 'insensitive' } },
              {
                lessonLinks: {
                  some: {
                    lesson: {
                      OR: [
                        { title: { contains: q, mode: 'insensitive' } },
                        {
                          path: {
                            scenario: {
                              title: { contains: q, mode: 'insensitive' },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const errorScopeWhere: Prisma.ErrorRecordWhereInput = {
      userId,
      ...(scenarioId ? buildErrorScenarioFilter(scenarioId) : {}),
    };

    const [groupedStates, totalErrorCount, scenarioRows, total, rows] =
      await Promise.all([
        this.prisma.knowledgeItem.groupBy({
          by: ['masteryState'],
          where: scopeWhere,
          _count: { _all: true },
        }),
        this.prisma.errorRecord.count({ where: errorScopeWhere }),
        this.prisma.scenario.findMany({
          where: {
            userId,
            paths: {
              some: {
                lessons: {
                  some: {
                    knowledgeLinks: {
                      some: {
                        knowledgeItem: { userId },
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
          select: { id: true, title: true, archivedAt: true },
        }),
        this.prisma.knowledgeItem.count({ where }),
        this.prisma.knowledgeItem.findMany({
          where,
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: limit,
          skip: offset,
          include: {
            lessonLinks: {
              orderBy: { id: 'desc' },
              take: 1,
              include: {
                lesson: {
                  select: {
                    title: true,
                    path: {
                      select: {
                        scenario: { select: { title: true } },
                      },
                    },
                  },
                },
              },
            },
            _count: {
              select: {
                evidenceRecords: true,
                errorRecords: true,
              },
            },
          },
        }),
      ]);

    const summary = buildKnowledgeSummary(groupedStates, totalErrorCount);
    const scenarios = sortScenarioOptions(scenarioRows);
    const items: KnowledgeListItemDto[] = rows.map((row) => {
      const latestLesson = row.lessonLinks[0]?.lesson ?? null;
      return {
        knowledgeItemId: row.id,
        kind: row.kind ?? KnowledgeKind.expression,
        expression: row.expression,
        meaningZh: row.meaningZh,
        usageSlot: row.usageSlot,
        usageNote: row.usageNote,
        exampleEn: row.exampleEn,
        exampleZh: row.exampleZh,
        masteryState: row.masteryState,
        sourceScenarioTitle: latestLesson?.path.scenario.title ?? null,
        sourceLessonTitle: latestLesson?.title ?? null,
        evidenceCount: row._count.evidenceRecords,
        errorCount: row._count.errorRecords,
        lastReviewedAt: row.lastReviewedAt?.toISOString() ?? null,
        nextReviewAt: row.nextReviewAt?.toISOString() ?? null,
      };
    });

    return {
      summary,
      scenarios,
      total,
      hasMore: offset + items.length < total,
      items,
    };
  }

  async getItemDetail(
    userId: string,
    knowledgeItemId: string,
  ): Promise<KnowledgeDetailResponse> {
    if (!uuidSchema.safeParse(knowledgeItemId).success) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Knowledge item not found',
      });
    }

    const item = await this.prisma.knowledgeItem.findFirst({
      where: { id: knowledgeItemId, userId },
      include: {
        lessonLinks: {
          orderBy: { id: 'desc' },
          include: {
            lesson: {
              select: {
                id: true,
                title: true,
                path: {
                  select: {
                    scenario: {
                      select: { id: true, title: true, archivedAt: true },
                    },
                  },
                },
              },
            },
          },
        },
        evidenceRecords: {
          where: { userId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: DETAIL_EVIDENCE_LIMIT,
          include: {
            lesson: { select: { title: true } },
          },
        },
        errorRecords: {
          where: { userId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: DETAIL_ERROR_LIMIT,
          include: {
            evidence: { select: { sourceType: true } },
            lesson: { select: { title: true } },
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

    const seenLessonIds = new Set<string>();
    const sources: KnowledgeSourceDto[] = [];
    for (const link of item.lessonLinks) {
      if (seenLessonIds.has(link.lesson.id)) continue;
      seenLessonIds.add(link.lesson.id);
      sources.push({
        lessonId: link.lesson.id,
        lessonTitle: link.lesson.title,
        scenarioId: link.lesson.path.scenario.id,
        scenarioTitle: link.lesson.path.scenario.title,
        scenarioArchived: link.lesson.path.scenario.archivedAt !== null,
      });
    }

    const itemKind = item.kind ?? KnowledgeKind.expression;
    const listening =
      itemKind === KnowledgeKind.listening_intent
        ? parseStoredListeningJson(item.listeningJson)
        : null;

    return {
      knowledgeItemId: item.id,
      kind: itemKind,
      expression: item.expression,
      meaningZh: item.meaningZh,
      usageSlot: item.usageSlot,
      usageNote: item.usageNote,
      exampleEn: item.exampleEn,
      exampleZh: item.exampleZh,
      ...(listening
        ? {
            variants: listening.variants,
            suggestedResponses: listening.suggestedResponses,
          }
        : {}),
      masteryState: item.masteryState,
      lastReviewedAt: item.lastReviewedAt?.toISOString() ?? null,
      nextReviewAt: item.nextReviewAt?.toISOString() ?? null,
      sources,
      evidences: item.evidenceRecords.map((ev) => {
        const feedback = extractFeedbackSummary(ev.feedbackJson);
        return {
          evidenceId: ev.id,
          reviewMode: ev.reviewMode,
          targetDemonstrated: ev.targetDemonstrated,
          targetVerificationStatus: readVerificationStatus(ev.feedbackJson),
          sourceType: ev.sourceType,
          assistanceLevel: ev.assistanceLevel,
          outcome: ev.outcome,
          userAnswer: ev.userAnswer,
          overallFeedback: feedback.overallFeedback,
          naturalRewrite: feedback.naturalRewrite,
          lessonTitle: ev.lesson?.title ?? null,
          createdAt: ev.createdAt.toISOString(),
        };
      }),
      errors: item.errorRecords.map((err) => ({
        errorId: err.id,
        errorCategory: err.errorCategory,
        wrongText: err.wrongText,
        correctedText: err.correctedText,
        reasonZh: err.reasonZh,
        sourceType: err.evidence.sourceType,
        lessonTitle: err.lesson?.title ?? null,
        createdAt: err.createdAt.toISOString(),
      })),
    };
  }

  async listErrors(
    userId: string,
    rawQuery: unknown,
  ): Promise<KnowledgeErrorListResponse> {
    const parsed = listKnowledgeErrorsQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const { scenarioId, category, q, limit, offset } = parsed.data;
    const scopeWhere: Prisma.ErrorRecordWhereInput = {
      userId,
      ...(scenarioId ? { AND: [buildErrorScenarioFilter(scenarioId)] } : {}),
    };
    const andClauses: Prisma.ErrorRecordWhereInput[] = [];
    if (scenarioId) {
      andClauses.push(buildErrorScenarioFilter(scenarioId));
    }
    if (q) {
      andClauses.push({
        OR: [
          { wrongText: { contains: q, mode: 'insensitive' } },
          { correctedText: { contains: q, mode: 'insensitive' } },
          { reasonZh: { contains: q, mode: 'insensitive' } },
          {
            lesson: {
              is: {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  {
                    path: {
                      scenario: {
                        title: { contains: q, mode: 'insensitive' },
                      },
                    },
                  },
                ],
              },
            },
          },
          {
            knowledgeItem: {
              is: {
                lessonLinks: {
                  some: {
                    lesson: {
                      OR: [
                        { title: { contains: q, mode: 'insensitive' } },
                        {
                          path: {
                            scenario: {
                              title: { contains: q, mode: 'insensitive' },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
        ],
      });
    }

    const where: Prisma.ErrorRecordWhereInput = {
      userId,
      ...(category ? { errorCategory: category } : {}),
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
    };

    const [groupedCategories, scenarioRows, total, rows] = await Promise.all([
      this.prisma.errorRecord.groupBy({
        by: ['errorCategory'],
        where: scopeWhere,
        _count: { _all: true },
      }),
      this.prisma.scenario.findMany({
        where: {
          userId,
          paths: {
            some: {
              lessons: {
                some: {
                  OR: [
                    { errorRecords: { some: { userId } } },
                    {
                      knowledgeLinks: {
                        some: {
                          knowledgeItem: {
                            errorRecords: { some: { userId } },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, title: true, archivedAt: true },
      }),
      this.prisma.errorRecord.count({ where }),
      this.prisma.errorRecord.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        skip: offset,
        include: {
          evidence: { select: { sourceType: true } },
          lesson: {
            select: {
              title: true,
              path: {
                select: {
                  scenario: { select: { title: true } },
                },
              },
            },
          },
          knowledgeItem: {
            select: {
              id: true,
              expression: true,
              masteryState: true,
            },
          },
        },
      }),
    ]);

    const categoryCounts = buildErrorCategoryCounts(groupedCategories);
    const scenarios = sortScenarioOptions(scenarioRows);
    const items: KnowledgeErrorItemDto[] = rows.map((row) => ({
      errorId: row.id,
      errorCategory: row.errorCategory,
      wrongText: row.wrongText,
      correctedText: row.correctedText,
      reasonZh: row.reasonZh,
      sourceType: row.evidence.sourceType,
      sourceScenarioTitle: row.lesson?.path.scenario.title ?? null,
      sourceLessonTitle: row.lesson?.title ?? null,
      knowledgeItemId: row.knowledgeItem?.id ?? null,
      knowledgeExpression: row.knowledgeItem?.expression ?? null,
      knowledgeMasteryState: row.knowledgeItem?.masteryState ?? null,
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      categoryCounts,
      scenarios,
      total,
      hasMore: offset + items.length < total,
      items,
    };
  }
}

function buildItemScenarioFilter(
  scenarioId: string,
): Prisma.KnowledgeItemWhereInput {
  return {
    lessonLinks: {
      some: {
        lesson: {
          path: { scenarioId },
        },
      },
    },
  };
}

function buildErrorScenarioFilter(
  scenarioId: string,
): Prisma.ErrorRecordWhereInput {
  return {
    OR: [
      { lesson: { is: { path: { scenarioId } } } },
      {
        knowledgeItem: {
          is: {
            lessonLinks: {
              some: {
                lesson: {
                  path: { scenarioId },
                },
              },
            },
          },
        },
      },
    ],
  };
}

function sortScenarioOptions(
  rows: Array<{ id: string; title: string; archivedAt: Date | null }>,
): KnowledgeScenarioOptionDto[] {
  const active: KnowledgeScenarioOptionDto[] = [];
  const archived: KnowledgeScenarioOptionDto[] = [];
  for (const row of rows) {
    const option: KnowledgeScenarioOptionDto = {
      scenarioId: row.id,
      scenarioTitle: row.title,
      scenarioArchived: row.archivedAt !== null,
    };
    if (option.scenarioArchived) {
      archived.push(option);
    } else {
      active.push(option);
    }
  }
  return [...active, ...archived];
}

function buildKnowledgeSummary(
  grouped: Array<{ masteryState: KnowledgeMasteryState; _count: { _all: number } }>,
  totalErrorCount: number,
): KnowledgeSummaryDto {
  const counts: Record<KnowledgeMasteryState, number> = {
    unseen: 0,
    exposed: 0,
    assisted: 0,
    independent: 0,
    retained: 0,
  };
  let totalCount = 0;
  for (const row of grouped) {
    counts[row.masteryState] = row._count._all;
    totalCount += row._count._all;
  }
  return {
    totalCount,
    unseenCount: counts.unseen,
    exposedCount: counts.exposed,
    assistedCount: counts.assisted,
    independentCount: counts.independent,
    retainedCount: counts.retained,
    totalErrorCount,
  };
}

function buildErrorCategoryCounts(
  grouped: Array<{ errorCategory: ErrorCategory; _count: { _all: number } }>,
): ErrorCategoryCountsDto {
  const counts: ErrorCategoryCountsDto = {
    total: 0,
    grammar: 0,
    word_choice: 0,
    chinglish: 0,
    missing_info: 0,
    tone: 0,
  };
  for (const row of grouped) {
    counts[row.errorCategory] = row._count._all;
    counts.total += row._count._all;
  }
  return counts;
}

function extractFeedbackSummary(json: Prisma.JsonValue): {
  overallFeedback: string | null;
  naturalRewrite: string | null;
} {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return { overallFeedback: null, naturalRewrite: null };
  }
  const record = json as Record<string, unknown>;
  const overallFeedback =
    typeof record.overallFeedback === 'string' && record.overallFeedback.trim().length > 0
      ? record.overallFeedback.trim()
      : null;
  const naturalRewrite =
    typeof record.naturalRewrite === 'string' && record.naturalRewrite.trim().length > 0
      ? record.naturalRewrite.trim()
      : null;
  // The review screen has its own transcript card. Keep the heard variant
  // visible on the timeline too, without duplicating it on older attempts.
  const transcript = typeof record.variantText === 'string' ? record.variantText.trim() : '';
  if (transcript && overallFeedback && !overallFeedback.includes(transcript)) {
    return { overallFeedback: overallFeedback + '\n原文：「' + transcript + '」', naturalRewrite };
  }
  return { overallFeedback, naturalRewrite };
}
