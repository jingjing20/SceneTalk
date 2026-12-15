import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import {
  AssistanceLevel,
  ConversationInputMode,
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  EvidenceOutcome,
  KnowledgeKind,
  LessonMaterialStatus,
} from '@prisma/client';
import { z } from 'zod';
import { AiInvalidOutputError, AiTimeoutError } from '../../ai/ai-errors';
import {
  ConversationExpressionContext,
  ConversationListeningIntentContext,
  ScenarioExamTaskContext,
} from '../../ai/conversation.prompt';
import { NextTurnAssist } from '../../ai/conversation.schema';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { parseStoredListeningJson } from '../learning/listening.types';
import {
  SCENARIO_EXAM_MAX_TURNS,
  SCENARIO_EXAM_MIN_TURNS,
} from './conversation.dto';
import {
  ConversationInteractionMetricsDto,
  ConversationSessionDto,
  ConversationSummaryFeedbackDto,
  ConversationTurnDto,
  MaterialLessonLike,
  ScenarioPathLessonLike,
} from './conversation.types';

const uuidSchema = z.string().uuid();

const ASSISTANCE_RANK: Record<AssistanceLevel, number> = {
  none: 0,
  hint: 1,
  full_reference: 2,
};

export function assertUuidOrNotFound(id: string): void {
  if (!uuidSchema.safeParse(id).success) {
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: 'Resource not found',
    });
  }
}

export function isExamMode(mode: ConversationSessionMode): boolean {
  return (
    mode === ConversationSessionMode.lesson_exam ||
    mode === ConversationSessionMode.scenario_exam
  );
}

export function computeScenarioExamMaxTurns(lessonCount: number): number {
  return Math.min(
    SCENARIO_EXAM_MAX_TURNS,
    Math.max(SCENARIO_EXAM_MIN_TURNS, lessonCount * 2 + 2),
  );
}

export function assertExamAssistanceAllowed(
  mode: ConversationSessionMode,
  assistanceLevel: AssistanceLevel,
  hintCount: number,
  maxHints: number | null,
): void {
  if (!isExamMode(mode)) {
    return;
  }

  if (assistanceLevel === AssistanceLevel.full_reference) {
    throw new BadRequestException({
      code: 'EXAM_ASSISTANCE_NOT_ALLOWED',
      message: '考试模式禁止查看完整参考表达',
    });
  }

  if (
    assistanceLevel === AssistanceLevel.hint &&
    maxHints !== null &&
    hintCount >= maxHints
  ) {
    throw new BadRequestException({
      code: 'EXAM_HINT_LIMIT_REACHED',
      message: `本场考试最多仅允许使用 ${maxHints} 次关键词提示`,
    });
  }
}

export function computeExamPassed(
  mode: ConversationSessionMode,
  feedback: ConversationSummaryFeedbackDto,
  highestAssistanceLevel: AssistanceLevel,
  hintCount: number,
  maxHints: number | null,
): boolean | null {
  if (!isExamMode(mode)) {
    return null;
  }

  const checklistAllPassed =
    feedback.checklist.length > 0 &&
    feedback.checklist.every((item) => item.passed);

  return (
    feedback.outcome === EvidenceOutcome.pass &&
    highestAssistanceLevel !== AssistanceLevel.full_reference &&
    (maxHints === null || hintCount <= maxHints) &&
    checklistAllPassed
  );
}

export function maxAssistanceLevel(
  current: AssistanceLevel,
  incoming: AssistanceLevel,
): AssistanceLevel {
  return ASSISTANCE_RANK[incoming] > ASSISTANCE_RANK[current]
    ? incoming
    : current;
}

export function mapConversationAiError(error: unknown): HttpException {
  if (error instanceof AiTimeoutError) {
    return new HttpException(
      { code: 'AI_TIMEOUT', message: 'AI 响应超时，请直接重试' },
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
    { code: 'AI_PROVIDER_ERROR', message: 'AI 对话服务暂时不可用，请重试' },
    HttpStatus.BAD_GATEWAY,
  );
}

export function buildScenarioTasks(
  lessons: ScenarioPathLessonLike[],
): ScenarioExamTaskContext[] {
  return lessons.map((lesson) => ({
    lessonId: lesson.id,
    title: lesson.title,
    goalDescription:
      lesson.communicationTask?.goalDescription ?? lesson.summary,
    successCriteria:
      lesson.communicationTask?.successCriteria ?? lesson.summary,
  }));
}

function isExpressionKnowledgeItem(item: { kind?: KnowledgeKind }): boolean {
  return (item.kind ?? KnowledgeKind.expression) === KnowledgeKind.expression;
}

export function extractLessonExpressions(
  lesson: MaterialLessonLike,
): ConversationExpressionContext[] {
  const materialLinks = (lesson.materials?.[0]?.knowledgeLinks ?? []).filter(
    (link) => isExpressionKnowledgeItem(link.knowledgeItem),
  );
  if (materialLinks.length > 0) {
    return materialLinks.map((link) => ({
      id: link.knowledgeItem.id,
      english: link.knowledgeItem.expression,
      meaningZh: link.knowledgeItem.meaningZh,
    }));
  }

  if (Array.isArray(lesson.previewExpressionsJson)) {
    return lesson.previewExpressionsJson
      .filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0,
      )
      .map((expr) => ({
        english: expr,
        meaningZh: '',
      }));
  }

  return [];
}

export function extractLessonListeningIntents(
  lesson: MaterialLessonLike,
  maxVariantsPerIntent?: number,
): ConversationListeningIntentContext[] {
  const links = lesson.materials?.[0]?.knowledgeLinks ?? [];
  const intents: ConversationListeningIntentContext[] = [];
  for (const link of links) {
    if (link.knowledgeItem.kind !== KnowledgeKind.listening_intent) {
      continue;
    }
    const listening = parseStoredListeningJson(link.knowledgeItem.listeningJson);
    const variantTexts = listening
      ? listening.variants.map((v) => v.text)
      : [link.knowledgeItem.expression];
    const limited =
      maxVariantsPerIntent !== undefined
        ? variantTexts.slice(0, maxVariantsPerIntent)
        : variantTexts;
    intents.push({
      meaningZh: link.knowledgeItem.meaningZh,
      variants: limited,
    });
  }
  return intents;
}

export function extractScenarioListeningIntents(
  lessons: MaterialLessonLike[],
  maxVariantsPerIntent = 2,
): ConversationListeningIntentContext[] {
  const seen = new Set<string>();
  const intents: ConversationListeningIntentContext[] = [];
  for (const lesson of lessons) {
    for (const intent of extractLessonListeningIntents(
      lesson,
      maxVariantsPerIntent,
    )) {
      const key = `${intent.meaningZh}::${intent.variants[0] ?? ''}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        intents.push(intent);
      }
    }
  }
  return intents;
}

export function extractScenarioExpressions(
  lessons: MaterialLessonLike[],
): ConversationExpressionContext[] {
  const seen = new Set<string>();
  const result: ConversationExpressionContext[] = [];
  for (const lesson of lessons) {
    for (const expr of extractLessonExpressions(lesson)) {
      const key = expr.english.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(expr);
      }
    }
  }
  return result;
}

export function extractScenarioKnowledgeItems(
  lessons: MaterialLessonLike[],
): Array<{ id: string; expression: string; usageSlot?: 'phrase' | 'sentence' | 'pattern'; meaningZh: string }> {
  const seen = new Set<string>();
  const items: Array<{ id: string; expression: string; usageSlot?: 'phrase' | 'sentence' | 'pattern'; meaningZh: string }> =
    [];
  for (const lesson of lessons) {
    const links = lesson.materials?.[0]?.knowledgeLinks ?? [];
    for (const link of links) {
      if (!isExpressionKnowledgeItem(link.knowledgeItem)) {
        continue;
      }
      if (!seen.has(link.knowledgeItem.id)) {
        seen.add(link.knowledgeItem.id);
        items.push({
          id: link.knowledgeItem.id,
          expression: link.knowledgeItem.expression,
          usageSlot: link.knowledgeItem.usageSlot,
          meaningZh: link.knowledgeItem.meaningZh,
        });
      }
    }
  }
  return items;
}

export function buildSessionPromptContext(session: {
  mode?: ConversationSessionMode;
  scenario?: {
    title: string;
    user?: { profile?: { selfAssessedLevel?: string | null } | null } | null;
  } | null;
  learningPath?: {
    lessons: ScenarioPathLessonLike[];
  } | null;
  communicationTask?: {
    goalDescription: string;
    successCriteria: string;
  } | null;
  lesson?: (MaterialLessonLike & {
    title: string;
    path: {
      scenario: { title: string };
      user: { profile: { selfAssessedLevel: string } | null };
    };
  }) | null;
}) {
  const mode = session.mode ?? ConversationSessionMode.practice;
  if (mode === ConversationSessionMode.scenario_exam) {
    const lessons = session.learningPath?.lessons ?? [];
    const scenarioTasks = buildScenarioTasks(lessons);
    const knowledgeItems = extractScenarioKnowledgeItems(lessons);
    return {
      selfAssessedLevel:
        session.scenario?.user?.profile?.selfAssessedLevel ?? 'beginner',
      scenarioTitle: session.scenario?.title ?? 'Scenario Exam',
      lessonTitle: `${session.scenario?.title ?? 'Scenario'} · 场景综合大考`,
      goalDescription: scenarioTasks
        .map((t, i) => `${i + 1}. ${t.goalDescription}`)
        .join('；'),
      successCriteria: scenarioTasks
        .map((t, i) => `${i + 1}. ${t.successCriteria}`)
        .join('；'),
      expressions: extractScenarioExpressions(lessons),
      listeningIntents: extractScenarioListeningIntents(lessons, 2),
      knowledgeItems,
      scenarioTasks,
    };
  }

  const lesson = session.lesson!;
  const knowledgeItems =
    lesson.materials?.[0]?.knowledgeLinks
      .filter((link) => isExpressionKnowledgeItem(link.knowledgeItem))
      .map((link) => ({
        id: link.knowledgeItem.id,
        expression: link.knowledgeItem.expression,
        usageSlot: link.knowledgeItem.usageSlot,
        meaningZh: link.knowledgeItem.meaningZh,
      })) ?? [];

  return {
    selfAssessedLevel:
      lesson.path.user.profile?.selfAssessedLevel ?? 'beginner',
    scenarioTitle: lesson.path.scenario.title,
    lessonTitle: lesson.title,
    goalDescription: session.communicationTask?.goalDescription ?? '',
    successCriteria: session.communicationTask?.successCriteria ?? '',
    expressions: extractLessonExpressions(lesson),
    listeningIntents: extractLessonListeningIntents(lesson),
    knowledgeItems,
    scenarioTasks: undefined,
  };
}

export function sanitizeCoachHint(
  hint: NextTurnAssist | null,
  mode: ConversationSessionMode,
): NextTurnAssist | null {
  if (!hint) {
    return null;
  }
  if (!isExamMode(mode)) {
    return hint;
  }
  return {
    hintKeywords: hint.hintKeywords,
    hintPattern: hint.hintPattern,
    fullReferenceEn: '',
  };
}

export interface TurnMetricsLike {
  id: string;
  speaker: ConversationSpeaker;
  inputMode: ConversationInputMode | null;
  transcriptRevealed?: boolean | null;
  translationRevealed?: boolean | null;
}

export function applyLocalRevealsToTurns<T extends TurnMetricsLike>(
  mode: ConversationSessionMode,
  turns: ReadonlyArray<T>,
  revealedTranscriptTurnIds: ReadonlyArray<string>,
  revealedTranslationTurnIds: ReadonlyArray<string>,
): T[] {
  const transcriptSet = isExamMode(mode)
    ? new Set(revealedTranscriptTurnIds)
    : new Set<string>();
  const translationSet = new Set(revealedTranslationTurnIds);

  return turns.map((turn) => {
    if (turn.speaker !== ConversationSpeaker.assistant) {
      return turn;
    }
    const transcriptRevealed =
      Boolean(turn.transcriptRevealed) || transcriptSet.has(turn.id);
    const translationRevealed =
      Boolean(turn.translationRevealed) || translationSet.has(turn.id);
    if (
      transcriptRevealed === Boolean(turn.transcriptRevealed) &&
      translationRevealed === Boolean(turn.translationRevealed)
    ) {
      return turn;
    }
    return { ...turn, transcriptRevealed, translationRevealed };
  });
}

export async function persistTurnReveals(
  tx: {
    conversationTurn?: {
      updateMany?: (args: {
        where: {
          sessionId: string;
          speaker: ConversationSpeaker;
          id: { in: string[] };
        };
        data: { transcriptRevealed?: boolean; translationRevealed?: boolean };
      }) => Promise<unknown>;
    };
  },
  sessionId: string,
  mode: ConversationSessionMode,
  revealedTranscriptTurnIds: ReadonlyArray<string>,
  revealedTranslationTurnIds: ReadonlyArray<string>,
): Promise<void> {
  if (!tx.conversationTurn?.updateMany) {
    return;
  }

  const transcriptIds = isExamMode(mode)
    ? [...new Set(revealedTranscriptTurnIds)]
    : [];
  const translationIds = [...new Set(revealedTranslationTurnIds)];

  if (transcriptIds.length > 0) {
    await tx.conversationTurn.updateMany({
      where: {
        sessionId,
        speaker: ConversationSpeaker.assistant,
        id: { in: transcriptIds },
      },
      data: { transcriptRevealed: true },
    });
  }

  if (translationIds.length > 0) {
    await tx.conversationTurn.updateMany({
      where: {
        sessionId,
        speaker: ConversationSpeaker.assistant,
        id: { in: translationIds },
      },
      data: { translationRevealed: true },
    });
  }
}

export function computeInteractionMetrics(
  mode: ConversationSessionMode,
  turns: ReadonlyArray<TurnMetricsLike>,
): ConversationInteractionMetricsDto {
  let voiceTurnCount = 0;
  let textTurnCount = 0;
  let partnerTurnCount = 0;
  let transcriptRevealCount = 0;
  let translationRevealCount = 0;
  const trackTranscript = isExamMode(mode);

  for (const turn of turns) {
    if (turn.speaker === ConversationSpeaker.user) {
      if (turn.inputMode === ConversationInputMode.voice) voiceTurnCount += 1;
      if (turn.inputMode === ConversationInputMode.text) textTurnCount += 1;
      continue;
    }
    partnerTurnCount += 1;
    if (trackTranscript && turn.transcriptRevealed) transcriptRevealCount += 1;
    if (turn.translationRevealed) translationRevealCount += 1;
  }

  return {
    voiceTurnCount,
    textTurnCount,
    partnerTurnCount,
    transcriptRevealCount,
    translationRevealCount,
  };
}

function parseInteractionMetrics(
  raw: unknown,
): ConversationInteractionMetricsDto | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const keys = [
    'voiceTurnCount',
    'textTurnCount',
    'partnerTurnCount',
    'transcriptRevealCount',
    'translationRevealCount',
  ] as const;
  for (const key of keys) {
    if (typeof obj[key] !== 'number' || !Number.isFinite(obj[key])) {
      return undefined;
    }
  }
  return {
    voiceTurnCount: obj.voiceTurnCount as number,
    textTurnCount: obj.textTurnCount as number,
    partnerTurnCount: obj.partnerTurnCount as number,
    transcriptRevealCount: obj.transcriptRevealCount as number,
    translationRevealCount: obj.translationRevealCount as number,
  };
}

export function parseSummaryFeedback(
  raw: unknown,
): ConversationSummaryFeedbackDto | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Partial<ConversationSummaryFeedbackDto>;
  if (!obj.outcome || typeof obj.overallFeedback !== 'string') {
    return null;
  }
  const interactionMetrics = parseInteractionMetrics(obj.interactionMetrics);
  return {
    outcome: obj.outcome,
    overallFeedback: obj.overallFeedback,
    strengths: Array.isArray(obj.strengths) ? obj.strengths : [],
    checklist: Array.isArray(obj.checklist) ? obj.checklist : [],
    demonstratedItems: Array.isArray(obj.demonstratedItems) ? obj.demonstratedItems : [],
    demonstratedKnowledgeItemIds: Array.isArray(
      obj.demonstratedKnowledgeItemIds,
    )
      ? obj.demonstratedKnowledgeItemIds
      : [],
    corrections: Array.isArray(obj.corrections) ? obj.corrections : [],
    ...(interactionMetrics ? { interactionMetrics } : {}),
  };
}

export function mapConversationTurn(
  turn: {
    id: string;
    turnIndex: number;
    speaker: ConversationSpeaker;
    textEn: string;
    translationZh: string | null;
    inputMode: ConversationInputMode | null;
    assistanceLevel: AssistanceLevel | null;
    transcriptRevealed?: boolean | null;
    translationRevealed?: boolean | null;
    coachHintJson: unknown;
    createdAt: Date;
  },
  mode: ConversationSessionMode,
): ConversationTurnDto {
  const rawHint =
    turn.coachHintJson && typeof turn.coachHintJson === 'object'
      ? (turn.coachHintJson as NextTurnAssist)
      : null;

  return {
    id: turn.id,
    turnIndex: turn.turnIndex,
    speaker: turn.speaker,
    textEn: turn.textEn,
    translationZh: turn.translationZh,
    inputMode: turn.inputMode,
    assistanceLevel: turn.assistanceLevel,
    transcriptRevealed: isExamMode(mode) && Boolean(turn.transcriptRevealed),
    translationRevealed: Boolean(turn.translationRevealed),
    coachHint: sanitizeCoachHint(rawHint, mode),
    createdAt: turn.createdAt.toISOString(),
  };
}

export function mapConversationSession(session: {
  id: string;
  mode?: ConversationSessionMode;
  status: ConversationSessionStatus;
  partnerRole: string;
  sceneContextZh: string;
  maxTurns: number;
  turnCount: number;
  hintCount?: number;
  maxHints?: number | null;
  passed?: boolean | null;
  highestAssistanceLevel: AssistanceLevel;
  evidenceId: string | null;
  summaryFeedbackJson: unknown;
  startedAt: Date;
  completedAt: Date | null;
  turns: Array<{
    id: string;
    turnIndex: number;
    speaker: ConversationSpeaker;
    textEn: string;
    translationZh: string | null;
    inputMode: ConversationInputMode | null;
    assistanceLevel: AssistanceLevel | null;
    transcriptRevealed?: boolean | null;
    translationRevealed?: boolean | null;
    coachHintJson: unknown;
    createdAt: Date;
  }>;
}): ConversationSessionDto {
  const mode = session.mode ?? ConversationSessionMode.practice;
  const summaryFeedback = parseSummaryFeedback(session.summaryFeedbackJson);
  const interactionMetrics =
    summaryFeedback?.interactionMetrics ??
    computeInteractionMetrics(mode, session.turns);

  return {
    id: session.id,
    mode,
    status: session.status,
    partnerRole: session.partnerRole,
    sceneContextZh: session.sceneContextZh,
    maxTurns: session.maxTurns,
    turnCount: session.turnCount,
    hintCount: session.hintCount ?? 0,
    maxHints: session.maxHints ?? null,
    passed: session.passed ?? null,
    highestAssistanceLevel: session.highestAssistanceLevel,
    interactionMetrics,
    evidenceId: session.evidenceId,
    summaryFeedback,
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt ? session.completedAt.toISOString() : null,
    turns: session.turns.map((t) => mapConversationTurn(t, mode)),
  };
}

export async function loadFullConversationSession(
  prisma: PrismaService,
  userId: string,
  sessionId: string,
) {
  return prisma.conversationSession.findFirst({
    where: { id: sessionId, userId },
    include: {
      turns: { orderBy: { turnIndex: 'asc' } },
      communicationTask: true,
      scenario: {
        include: {
          user: { include: { profile: true } },
        },
      },
      learningPath: {
        include: {
          lessons: {
            where: { archivedAt: null },
            orderBy: { sortOrder: 'asc' },
            include: {
              communicationTask: true,
              materials: {
                where: { status: LessonMaterialStatus.succeeded },
                orderBy: { version: 'desc' },
                take: 1,
                include: {
                  knowledgeLinks: {
                    orderBy: { sortOrder: 'asc' },
                    include: { knowledgeItem: true },
                  },
                },
              },
            },
          },
        },
      },
      lesson: {
        include: {
          path: {
            include: {
              scenario: true,
              user: { include: { profile: true } },
            },
          },
          materials: {
            where: { status: LessonMaterialStatus.succeeded },
            orderBy: { version: 'desc' },
            take: 1,
            include: {
              knowledgeLinks: {
                orderBy: { sortOrder: 'asc' },
                include: { knowledgeItem: true },
              },
            },
          },
        },
      },
    },
  });
}
