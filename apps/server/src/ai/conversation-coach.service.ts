import { verifyTargetDemonstration } from '../modules/learning/target-verification';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiInvalidOutputError } from './ai-errors';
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
  SchemaValidationResult,
} from './conversation.schema';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';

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
    const userPrompt = buildConversationOpeningUserPrompt(input);
    return this.executeWithRepairRetry(
      'opening',
      CONVERSATION_OPENING_SYSTEM_PROMPT,
      userPrompt,
      parseAndValidateConversationOpening,
    );
  }

  async generateReply(
    input: ConversationReplyPromptInput,
  ): Promise<ConversationReplyOutput> {
    const userPrompt = buildConversationReplyUserPrompt(input);
    return this.executeWithRepairRetry(
      'reply',
      CONVERSATION_REPLY_SYSTEM_PROMPT,
      userPrompt,
      parseAndValidateConversationReply,
    );
  }

  async evaluateSession(
    input: ConversationEvalPromptInput,
  ): Promise<ConversationEvaluationOutput> {
    const userPrompt = buildConversationEvalUserPrompt(input);
    const validIds = new Set(input.knowledgeItems.map((k) => k.id));
    const validLessonIds = new Set(
      (input.scenarioTasks ?? []).map((task) => task.lessonId),
    );
    const result = await this.executeWithRepairRetry(
      'evaluation',
      CONVERSATION_EVAL_SYSTEM_PROMPT,
      userPrompt,
      (raw) =>
        parseAndValidateConversationEvaluation(raw, validIds, {
          mode: input.mode ?? 'practice',
          validLessonIds,
        }),
    );
    const utterances = input.transcript.filter(t => t.speaker === 'user').map(t => t.textEn);
    const seen = new Set<string>();
    const demonstratedKnowledgeItems = result.demonstratedKnowledgeItems.filter(candidate => {
      const id = candidate.knowledgeItemId;
      const item = input.knowledgeItems.find(k => k.id === id);
      if (!item || seen.has(id)) return false;
      // Each knowledge item is graded separately from the session outcome.
      const verified = verifyTargetDemonstration(item, candidate.matchedUtteranceSegment,
        utterances, 'pass', result.corrections.some(c => c.knowledgeItemId === id));
      if (verified.passed) seen.add(id);
      return verified.passed;
    });
    return { ...result, demonstratedKnowledgeItems, demonstratedKnowledgeItemIds: [...seen] };
  }

  private async executeWithRepairRetry<T>(
    label: string,
    systemPrompt: string,
    userPrompt: string,
    validator: (raw: string) => SchemaValidationResult<T>,
  ): Promise<T> {
    const firstResponse = await this.llmClient.completeJson({
      systemPrompt,
      userPrompt,
      timeoutMs: CONVERSATION_TIMEOUT_MS,
    });

    const firstValidation = validator(firstResponse.content);
    if (firstValidation.ok && firstValidation.data) {
      return firstValidation.data;
    }

    this.logger.warn(
      `Conversation ${label} first attempt invalid (${firstValidation.errorSummary}), retrying once`,
    );

    const repairPrompt = buildConversationRepairPrompt(
      userPrompt,
      firstResponse.content,
      firstValidation.errorSummary ?? 'Schema validation failed',
    );
    const secondResponse = await this.llmClient.completeJson({
      systemPrompt,
      userPrompt: repairPrompt,
      timeoutMs: CONVERSATION_TIMEOUT_MS,
    });

    const secondValidation = validator(secondResponse.content);
    if (secondValidation.ok && secondValidation.data) {
      return secondValidation.data;
    }

    throw new AiInvalidOutputError(
      secondValidation.errorSummary ??
        `Conversation ${label} output remained invalid after retry`,
    );
  }
}
