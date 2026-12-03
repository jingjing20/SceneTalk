import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiInvalidOutputError } from './ai-errors';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';
import {
  buildRepairUserPrompt,
  buildScenarioPlanUserPrompt,
  SCENARIO_PLAN_SYSTEM_PROMPT,
  ScenarioPlanPromptInput,
} from './scenario-plan.prompt';
import {
  parseAndValidateScenarioPlan,
  ScenarioPlanOutput,
} from './scenario-plan.schema';

const PLAN_TIMEOUT_MS = 30_000;

@Injectable()
export class ScenarioPlanGeneratorService {
  private readonly logger = new Logger(ScenarioPlanGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: ScenarioPlanPromptInput): Promise<ScenarioPlanOutput> {
    const userPrompt = buildScenarioPlanUserPrompt(input);
    const firstResponse = await this.llmClient.completeJson({
      systemPrompt: SCENARIO_PLAN_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: PLAN_TIMEOUT_MS,
    });

    const firstValidation = parseAndValidateScenarioPlan(firstResponse.content);
    if (firstValidation.ok && firstValidation.data) {
      return firstValidation.data;
    }

    if (firstValidation.rejected) {
      throw new AiInvalidOutputError('Input is not a valid English communication scenario');
    }

    this.logger.warn(
      `Scenario plan first attempt invalid (${firstValidation.errorSummary}), retrying once`,
    );

    const repairPrompt = buildRepairUserPrompt(
      userPrompt,
      firstResponse.content,
      firstValidation.errorSummary ?? 'Schema validation failed',
    );
    const secondResponse = await this.llmClient.completeJson({
      systemPrompt: SCENARIO_PLAN_SYSTEM_PROMPT,
      userPrompt: repairPrompt,
      timeoutMs: PLAN_TIMEOUT_MS,
    });

    const secondValidation = parseAndValidateScenarioPlan(secondResponse.content);
    if (secondValidation.ok && secondValidation.data) {
      return secondValidation.data;
    }

    throw new AiInvalidOutputError(
      secondValidation.errorSummary ?? 'Scenario plan output remained invalid after retry',
    );
  }
}
