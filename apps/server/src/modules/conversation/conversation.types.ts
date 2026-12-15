import {
  AssistanceLevel,
  ConversationInputMode,
  ConversationSessionMode,
  ConversationSessionStatus,
  ConversationSpeaker,
  ErrorCategory,
  EvidenceOutcome,
  KnowledgeKind,
} from '@prisma/client';
import { NextTurnAssist } from '../../ai/conversation.schema';

export interface ConversationCorrectionDto {
  category: ErrorCategory;
  originalSegment: string;
  suggestedSegment: string;
  reasonZh: string;
  knowledgeItemId: string | null;
}

export interface ConversationChecklistItemDto {
  label: string;
  lessonId: string | null;
  passed: boolean;
  evidenceZh: string;
}

export interface ConversationInteractionMetricsDto {
  voiceTurnCount: number;
  textTurnCount: number;
  partnerTurnCount: number;
  transcriptRevealCount: number;
  translationRevealCount: number;
}

export interface ConversationSummaryFeedbackDto {
  outcome: EvidenceOutcome;
  overallFeedback: string;
  strengths: string[];
  checklist: ConversationChecklistItemDto[];
  demonstratedKnowledgeItemIds: string[];
  demonstratedItems: Array<{ knowledgeItemId: string; matchedUtteranceSegment: string }>;
  corrections: ConversationCorrectionDto[];
  interactionMetrics?: ConversationInteractionMetricsDto;
}

export interface ConversationTurnDto {
  id: string;
  turnIndex: number;
  speaker: ConversationSpeaker;
  textEn: string;
  translationZh: string | null;
  inputMode: ConversationInputMode | null;
  assistanceLevel: AssistanceLevel | null;
  transcriptRevealed: boolean;
  translationRevealed: boolean;
  coachHint: NextTurnAssist | null;
  createdAt: string;
}

export interface ConversationSessionDto {
  id: string;
  mode: ConversationSessionMode;
  status: ConversationSessionStatus;
  partnerRole: string;
  sceneContextZh: string;
  maxTurns: number;
  turnCount: number;
  hintCount: number;
  maxHints: number | null;
  passed: boolean | null;
  highestAssistanceLevel: AssistanceLevel;
  interactionMetrics: ConversationInteractionMetricsDto;
  evidenceId: string | null;
  summaryFeedback: ConversationSummaryFeedbackDto | null;
  startedAt: string;
  completedAt: string | null;
  turns: ConversationTurnDto[];
}

export interface LatestConversationResponse {
  lesson: {
    id: string;
    scenarioId: string | null;
    title: string;
    nextLessonId: string | null;
    lessonExamPassed: boolean;
    communicationTask: {
      id: string;
      goalDescription: string;
      successCriteria: string;
    } | null;
  };
  session: ConversationSessionDto | null;
}

export interface ScenarioExamTaskDto {
  lessonId: string;
  title: string;
  goalDescription: string;
  successCriteria: string;
  lessonExamPassed: boolean;
}

export interface LatestScenarioExamResponse {
  scenario: {
    id: string;
    title: string;
    unlocked: boolean;
    passedLessonCount: number;
    totalLessonCount: number;
    examPassed: boolean;
    tasks: ScenarioExamTaskDto[];
  };
  session: ConversationSessionDto | null;
}

export interface StartConversationResult {
  session: ConversationSessionDto;
  created: boolean;
}

export interface TranscribeAudioResponse {
  transcript: string;
  durationMs: number | null;
  model: string;
}

export interface SubmitTurnResponse {
  session: {
    id: string;
    mode: ConversationSessionMode;
    status: ConversationSessionStatus;
    turnCount: number;
    maxTurns: number;
    hintCount: number;
    maxHints: number | null;
    highestAssistanceLevel: AssistanceLevel;
    interactionMetrics: ConversationInteractionMetricsDto;
  };
  userTurn: ConversationTurnDto;
  assistantTurn: ConversationTurnDto;
  shouldWrapUp: boolean;
}

export interface FinishConversationResponse {
  sessionId: string;
  mode: ConversationSessionMode;
  status: ConversationSessionStatus;
  evidenceId: string;
  highestAssistanceLevel: AssistanceLevel;
  hintCount: number;
  maxHints: number | null;
  passed: boolean | null;
  interactionMetrics: ConversationInteractionMetricsDto;
  outcome: EvidenceOutcome;
  overallFeedback: string;
  strengths: string[];
  checklist: ConversationChecklistItemDto[];
  demonstratedKnowledgeItemIds: string[];
  demonstratedItems: Array<{ knowledgeItemId: string; matchedUtteranceSegment: string }>;
  corrections: ConversationCorrectionDto[];
  completedAt: string;
}

export interface MaterialLessonLike {
  previewExpressionsJson: unknown;
  materials?: Array<{
    knowledgeLinks: Array<{
      knowledgeItem: {
        id: string;
        kind?: KnowledgeKind;
        usageSlot?: 'phrase' | 'sentence' | 'pattern';
        expression: string;
        meaningZh: string;
        listeningJson?: unknown;
      };
    }>;
  }>;
}

export interface ScenarioPathLessonLike extends MaterialLessonLike {
  id: string;
  title: string;
  summary: string;
  communicationTask: {
    id: string;
    goalDescription: string;
    successCriteria: string;
  } | null;
  conversationSessions?: Array<{
    mode?: ConversationSessionMode;
    status?: ConversationSessionStatus;
    passed: boolean | null;
  }>;
}
