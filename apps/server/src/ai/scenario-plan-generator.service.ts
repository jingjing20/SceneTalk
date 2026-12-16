import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { runStructuredJsonLlm } from './structured-llm.runner';

const PLAN_TIMEOUT_MS = 30_000;

@Injectable()
export class ScenarioPlanGeneratorService {
  private readonly logger = new Logger(ScenarioPlanGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: ScenarioPlanPromptInput): Promise<ScenarioPlanOutput> {
    return runStructuredJsonLlm(this.llmClient, {
      name: 'generate-scenario-plan',
      asType: 'chain',
      feature: 'scenario-plan',
      traceInput: {
        rawInput: input.rawInput,
        selfAssessedLevel: input.selfAssessedLevel,
        hasUserFeedback: Boolean(input.userFeedback),
      },
      traceMetadata: {
        level: input.selfAssessedLevel,
        hasUserFeedback: Boolean(input.userFeedback),
      },
      systemPrompt: SCENARIO_PLAN_SYSTEM_PROMPT,
      userPrompt: buildScenarioPlanUserPrompt(input),
      timeoutMs: PLAN_TIMEOUT_MS,
      validate: parseAndValidateScenarioPlan,
      buildRepairPrompt: buildRepairUserPrompt,
      rejectedErrorMessage: 'Input is not a valid English communication scenario',
      retryExhaustedMessage: 'Scenario plan output remained invalid after retry',
      logger: this.logger,
    });
  }
}
