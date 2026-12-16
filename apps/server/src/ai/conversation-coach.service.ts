import { Inject, Injectable, Logger } from '@nestjs/common';
import { startActiveObservation } from '@langfuse/tracing';
import { verifyTargetDemonstration } from '../modules/learning/target-verification';
import {
  buildConversationEvalUserPrompt,
  buildConversationOpeningUserPrompt,
  buildConversationRepairPrompt,
  buildConversationReplyUserPrompt,
  CONVERSATION_EVAL_SYSTEM_PROMPT,
  CONVERSATION_OPENING_SYSTEM_PROMPT,
  CONVERSATION_REPLY_SYSTEM_PROMPT,
  ConversationEvalPromptInput,
  ConversationOpeningPromptInput,
  ConversationReplyPromptInput,
} from './conversation.prompt';
import {
  ConversationEvaluationOutput,
  ConversationOpeningOutput,
  ConversationReplyOutput,
  parseAndValidateConversationEvaluation,
  parseAndValidateConversationOpening,
  parseAndValidateConversationReply,
} from './conversation.schema';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';
import { runStructuredJsonLlm } from './structured-llm.runner';

const CONVERSATION_TIMEOUT_MS = 25_000;

@Injectable()
export class ConversationCoachService {
  private readonly logger = new Logger(ConversationCoachService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generateOpening(
    input: ConversationOpeningPromptInput,
  ): Promise<ConversationOpeningOutput> {
    const mode = input.mode ?? 'practice';
    return runStructuredJsonLlm(this.llmClient, {
      name: 'generate-conversation-opening',
      asType: 'chain',
      feature: 'conversation',
      tags: [mode],
      traceInput: {
        mode,
        scenarioTitle: input.scenarioTitle,
        lessonTitle: input.lessonTitle,
        goalDescription: input.goalDescription,
        selfAssessedLevel: input.selfAssessedLevel,
      },
      traceMetadata: {
        mode,
        level: input.selfAssessedLevel,
      },
      systemPrompt: CONVERSATION_OPENING_SYSTEM_PROMPT,
      userPrompt: buildConversationOpeningUserPrompt(input),
      timeoutMs: CONVERSATION_TIMEOUT_MS,
      validate: parseAndValidateConversationOpening,
      buildRepairPrompt: buildConversationRepairPrompt,
      retryExhaustedMessage: 'Conversation opening output remained invalid after retry',
      logger: this.logger,
    });
  }

  async generateReply(
    input: ConversationReplyPromptInput,
  ): Promise<ConversationReplyOutput> {
    const mode = input.mode ?? 'practice';
    return runStructuredJsonLlm(this.llmClient, {
      name: 'generate-conversation-reply',
      asType: 'chain',
      feature: 'conversation',
      tags: [mode],
      traceInput: {
        mode,
        partnerRole: input.partnerRole,
        nextUserTurnNumber: input.nextUserTurnNumber,
        maxTurns: input.maxTurns,
        latestUserUtterance: input.latestUserUtterance,
      },
      traceMetadata: {
        mode,
        turnNumber: input.nextUserTurnNumber,
        maxTurns: input.maxTurns,
        level: input.selfAssessedLevel,
      },
      systemPrompt: CONVERSATION_REPLY_SYSTEM_PROMPT,
      userPrompt: buildConversationReplyUserPrompt(input),
      timeoutMs: CONVERSATION_TIMEOUT_MS,
      validate: parseAndValidateConversationReply,
      buildRepairPrompt: buildConversationRepairPrompt,
      retryExhaustedMessage: 'Conversation reply output remained invalid after retry',
      logger: this.logger,
    });
  }

  async evaluateSession(
    input: ConversationEvalPromptInput,
  ): Promise<ConversationEvaluationOutput> {
    const mode = input.mode ?? 'practice';
    const validIds = new Set(input.knowledgeItems.map((k) => k.id));
    const validLessonIds = new Set(
      (input.scenarioTasks ?? []).map((task) => task.lessonId),
    );
    const userUtterances = input.transcript
      .filter((turn) => turn.speaker === 'user')
      .map((turn) => turn.textEn);

    return runStructuredJsonLlm(this.llmClient, {
      name: 'evaluate-conversation-session',
      asType: 'evaluator',
      feature: 'conversation',
      tags: [mode],
      traceInput: {
        mode,
        scenarioTitle: input.scenarioTitle,
        lessonTitle: input.lessonTitle,
        highestAssistanceLevel: input.highestAssistanceLevel,
        hintCount: input.hintCount ?? 0,
        userTurnCount: userUtterances.length,
        transcript: input.transcript,
      },
      traceMetadata: {
        mode,
        highestAssistanceLevel: input.highestAssistanceLevel,
        hintCount: input.hintCount ?? 0,
        userTurnCount: userUtterances.length,
        level: input.selfAssessedLevel,
      },
      systemPrompt: CONVERSATION_EVAL_SYSTEM_PROMPT,
      userPrompt: buildConversationEvalUserPrompt(input),
      timeoutMs: CONVERSATION_TIMEOUT_MS,
      validate: (raw) =>
        parseAndValidateConversationEvaluation(raw, validIds, {
          mode,
          validLessonIds,
        }),
      buildRepairPrompt: buildConversationRepairPrompt,
      postProcess: (result) =>
        this.verifyDemonstratedTargets(input, userUtterances, result),
      retryExhaustedMessage: 'Conversation evaluation output remained invalid after retry',
      logger: this.logger,
    });
  }

  private verifyDemonstratedTargets(
    input: ConversationEvalPromptInput,
    userUtterances: string[],
    result: ConversationEvaluationOutput,
  ): ConversationEvaluationOutput {
    return startActiveObservation(
      'verify-target-demonstration',
      (evaluator) => {
        const seen = new Set<string>();
        const demonstratedKnowledgeItems =
          result.demonstratedKnowledgeItems.filter((candidate) => {
            const id = candidate.knowledgeItemId;
            const item = input.knowledgeItems.find((k) => k.id === id);
            if (!item || seen.has(id)) {
              return false;
            }
            const hasCorrection = result.corrections.some(
              (c) => c.knowledgeItemId === id,
            );
            // Each knowledge item is graded separately from the session outcome.
            const verified = verifyTargetDemonstration(
              item,
              candidate.matchedUtteranceSegment,
              userUtterances,
              'pass',
              hasCorrection,
            );
            if (verified.passed) {
              seen.add(id);
            }
            return verified.passed;
          });

        const verifiedIds = [...seen];
        evaluator.update({
          input: {
            candidateCount: result.demonstratedKnowledgeItems.length,
            knowledgeItemCount: input.knowledgeItems.length,
          },
          output: {
            verifiedCount: verifiedIds.length,
            verifiedIds,
          },
        });
        return {
          ...result,
          demonstratedKnowledgeItems,
          demonstratedKnowledgeItemIds: verifiedIds,
        };
      },
      { asType: 'evaluator' },
    );
  }
}
