import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiInvalidOutputError } from './ai-errors';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';
import {
  buildPracticeSetRepairPrompt,
  buildPracticeSetUserPrompt,
  PRACTICE_SET_SYSTEM_PROMPT,
  PracticeSetPromptInput,
} from './practice-set.prompt';
import {
  parseAndValidatePracticeSet,
  PracticeSetOutput,
} from './practice-set.schema';

const PRACTICE_GEN_TIMEOUT_MS = 30_000;

@Injectable()
export class PracticeSetGeneratorService {
  private readonly logger = new Logger(PracticeSetGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: PracticeSetPromptInput): Promise<PracticeSetOutput> {
    const validIds = new Set(input.expressions.map((e) => e.knowledgeItemId));
    const userPrompt = buildPracticeSetUserPrompt(input);

    const firstResponse = await this.llmClient.completeJson({
      systemPrompt: PRACTICE_SET_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: PRACTICE_GEN_TIMEOUT_MS,
    });

    const firstValidation = parseAndValidatePracticeSet(
      firstResponse.content,
      validIds,
    );
    if (firstValidation.ok && firstValidation.data) {
      return firstValidation.data;
    }

    this.logger.warn(
      `Practice set first attempt invalid (${firstValidation.errorSummary}), retrying once`,
    );

    const repairPrompt = buildPracticeSetRepairPrompt(
      userPrompt,
      firstResponse.content,
      firstValidation.errorSummary ?? 'Schema validation failed',
    );
    const secondResponse = await this.llmClient.completeJson({
      systemPrompt: PRACTICE_SET_SYSTEM_PROMPT,
      userPrompt: repairPrompt,
      timeoutMs: PRACTICE_GEN_TIMEOUT_MS,
    });

    const secondValidation = parseAndValidatePracticeSet(
      secondResponse.content,
      validIds,
    );
    if (secondValidation.ok && secondValidation.data) {
      return secondValidation.data;
    }

    throw new AiInvalidOutputError(
      secondValidation.errorSummary ?? 'Practice set output remained invalid after retry',
    );
  }
}
