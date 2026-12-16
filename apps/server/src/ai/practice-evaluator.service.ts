import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { runStructuredJsonLlm } from './structured-llm.runner';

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
    return runStructuredJsonLlm(this.llmClient, {
      name: 'evaluate-practice-answer',
      asType: 'evaluator',
      feature: 'practice-eval',
      tags: [input.itemType],
      traceInput: {
        targetExpression: input.targetExpression,
        itemType: input.itemType,
        promptZh: input.promptZh,
        partnerLineEn: input.partnerLineEn,
        userAnswer: input.userAnswer,
        assistanceLevel: input.assistanceLevel,
      },
      traceMetadata: {
        itemType: input.itemType,
        assistanceLevel: input.assistanceLevel,
        level: input.selfAssessedLevel,
      },
      systemPrompt: PRACTICE_EVAL_SYSTEM_PROMPT,
      userPrompt: buildPracticeEvalUserPrompt(input),
      timeoutMs: EVAL_TIMEOUT_MS,
      validate: parseAndValidatePracticeEvaluation,
      buildRepairPrompt: buildPracticeEvalRepairPrompt,
      retryExhaustedMessage: 'Practice evaluation output remained invalid after retry',
      logger: this.logger,
    });
  }
}
