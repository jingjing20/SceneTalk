import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiInvalidOutputError } from './ai-errors';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';
import {
  buildPracticeEvalRepairPrompt,
  buildPracticeEvalUserPrompt,
  PRACTICE_EVAL_SYSTEM_PROMPT,
  PracticeEvalPromptInput,
} from './practice-eval.prompt';
import {
  parseAndValidatePracticeEvaluation,
  PracticeEvaluationOutput,
} from './practice-eval.schema';

const EVAL_TIMEOUT_MS = 20_000;

@Injectable()
export class PracticeEvaluatorService {
  private readonly logger = new Logger(PracticeEvaluatorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async evaluate(
    input: PracticeEvalPromptInput,
  ): Promise<PracticeEvaluationOutput> {
    const userPrompt = buildPracticeEvalUserPrompt(input);
    const firstResponse = await this.llmClient.completeJson({
      systemPrompt: PRACTICE_EVAL_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: EVAL_TIMEOUT_MS,
    });

    const firstValidation = parseAndValidatePracticeEvaluation(
      firstResponse.content,
    );
    if (firstValidation.ok && firstValidation.data) {
      return firstValidation.data;
    }

    this.logger.warn(
      `Practice evaluation first attempt invalid (${firstValidation.errorSummary}), retrying once`,
    );

    const repairPrompt = buildPracticeEvalRepairPrompt(
      userPrompt,
      firstResponse.content,
      firstValidation.errorSummary ?? 'Schema validation failed',
    );
    const secondResponse = await this.llmClient.completeJson({
      systemPrompt: PRACTICE_EVAL_SYSTEM_PROMPT,
      userPrompt: repairPrompt,
      timeoutMs: EVAL_TIMEOUT_MS,
    });

    const secondValidation = parseAndValidatePracticeEvaluation(
      secondResponse.content,
    );
    if (secondValidation.ok && secondValidation.data) {
      return secondValidation.data;
    }

    throw new AiInvalidOutputError(
      secondValidation.errorSummary ?? 'Practice evaluation output remained invalid after retry',
    );
  }
}
