import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { runStructuredJsonLlm } from './structured-llm.runner';

const REVIEW_PROMPT_TIMEOUT_MS = 20_000;

@Injectable()
export class ReviewPromptGeneratorService {
  private readonly logger = new Logger(ReviewPromptGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: ReviewPromptInput): Promise<ReviewPromptOutput> {
    return runStructuredJsonLlm(this.llmClient, {
      name: 'generate-review-prompt',
      asType: 'chain',
      feature: 'review-prompt',
      traceInput: {
        expression: input.expression,
        meaningZh: input.meaningZh,
        selfAssessedLevel: input.selfAssessedLevel,
        hasLatestError: Boolean(input.latestError),
      },
      traceMetadata: {
        level: input.selfAssessedLevel,
        hasLatestError: Boolean(input.latestError),
      },
      systemPrompt: REVIEW_PROMPT_SYSTEM_PROMPT,
      userPrompt: buildReviewPromptUserPrompt(input),
      timeoutMs: REVIEW_PROMPT_TIMEOUT_MS,
      validate: (raw) => parseAndValidateReviewPrompt(raw, input.expression),
      buildRepairPrompt: buildReviewPromptRepairPrompt,
      retryExhaustedMessage: 'Review prompt output remained invalid after retry',
      logger: this.logger,
    });
  }
}
