import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiInvalidOutputError } from './ai-errors';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';
import {
  buildReviewPromptRepairPrompt,
  buildReviewPromptUserPrompt,
  REVIEW_PROMPT_SYSTEM_PROMPT,
  ReviewPromptInput,
} from './review-prompt.prompt';
import {
  parseAndValidateReviewPrompt,
  ReviewPromptOutput,
} from './review-prompt.schema';

const REVIEW_PROMPT_TIMEOUT_MS = 20_000;

@Injectable()
export class ReviewPromptGeneratorService {
  private readonly logger = new Logger(ReviewPromptGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: ReviewPromptInput): Promise<ReviewPromptOutput> {
    const userPrompt = buildReviewPromptUserPrompt(input);
    const firstResponse = await this.llmClient.completeJson({
      systemPrompt: REVIEW_PROMPT_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: REVIEW_PROMPT_TIMEOUT_MS,
    });

    const firstValidation = parseAndValidateReviewPrompt(
      firstResponse.content,
      input.expression,
    );
    if (firstValidation.ok && firstValidation.data) {
      return firstValidation.data;
    }

    this.logger.warn(
      `Review prompt first attempt invalid (${firstValidation.errorSummary}), retrying once`,
    );

    const repairPrompt = buildReviewPromptRepairPrompt(
      userPrompt,
      firstResponse.content,
      firstValidation.errorSummary ?? 'Schema validation failed',
    );
    const secondResponse = await this.llmClient.completeJson({
      systemPrompt: REVIEW_PROMPT_SYSTEM_PROMPT,
      userPrompt: repairPrompt,
      timeoutMs: REVIEW_PROMPT_TIMEOUT_MS,
    });

    const secondValidation = parseAndValidateReviewPrompt(
      secondResponse.content,
      input.expression,
    );
    if (secondValidation.ok && secondValidation.data) {
      return secondValidation.data;
    }

    throw new AiInvalidOutputError(
      secondValidation.errorSummary ??
        'Review prompt output remained invalid after retry',
    );
  }
}
