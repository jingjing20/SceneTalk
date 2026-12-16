import { Logger } from '@nestjs/common';
import {
  LangfuseChain,
  LangfuseEvaluator,
  startActiveObservation,
} from '@langfuse/tracing';
import { runInPropagatedTraceScope } from '../infra/observability/langfuse';
import { AiInvalidOutputError } from './ai-errors';
import { LlmClient } from './llm-client.interface';

export interface StructuredValidationResult<T> {
  ok: boolean;
  data?: T;
  errorSummary?: string;
  rejected?: boolean;
}

export interface StructuredLlmTaskOptions<T> {
  name: string;
  asType?: 'chain' | 'evaluator';
  feature: string;
  tags?: string[];
  traceInput: unknown;
  traceMetadata?: Record<string, unknown>;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs: number;
  validate: (raw: string) => StructuredValidationResult<T>;
  buildRepairPrompt: (
    originalUserPrompt: string,
    invalidOutput: string,
    errorSummary: string,
  ) => string;
  postProcess?: (data: T) => T;
  rejectedErrorMessage?: string;
  retryExhaustedMessage: string;
  logger?: Pick<Logger, 'warn'>;
}

export async function runStructuredJsonLlm<T>(
  llmClient: LlmClient,
  options: StructuredLlmTaskOptions<T>,
): Promise<T> {
  const observationType = options.asType ?? 'chain';
  const tags = [options.feature, ...(options.tags ?? [])];
  const baseMetadata = {
    feature: options.feature,
    ...(options.traceMetadata ?? {}),
  };

  return runInPropagatedTraceScope(
    {
      traceName: options.name,
      tags,
      metadata: baseMetadata,
    },
    () =>
      startRootObservation(options.name, observationType, async (rootSpan) => {
        rootSpan.update({
          input: options.traceInput,
          metadata: baseMetadata,
        });

        try {
          const { data, attempts } = await executeWithRepairRetry(
            llmClient,
            options,
          );
          const finalData = options.postProcess ? options.postProcess(data) : data;
          rootSpan.update({
            output: finalData,
            metadata: {
              attempts,
              repaired: attempts > 1,
            },
          });
          return finalData;
        } catch (error) {
          rootSpan.update({
            level: 'ERROR',
            statusMessage: error instanceof Error ? error.message : String(error),
          });
          throw error;
        }
      }),
  );
}

function startRootObservation<T>(
  name: string,
  asType: 'chain' | 'evaluator',
  fn: (span: LangfuseChain | LangfuseEvaluator) => Promise<T>,
): Promise<T> {
  if (asType === 'evaluator') {
    return startActiveObservation(name, fn, { asType: 'evaluator' });
  }
  return startActiveObservation(name, fn, { asType: 'chain' });
}

async function executeWithRepairRetry<T>(
  llmClient: LlmClient,
  options: StructuredLlmTaskOptions<T>,
): Promise<{ data: T; attempts: number }> {
  const firstResponse = await llmClient.completeJson({
    systemPrompt: options.systemPrompt,
    userPrompt: options.userPrompt,
    timeoutMs: options.timeoutMs,
    traceName: `${options.name}.attempt-1`,
    traceMetadata: {
      attempt: 1,
      repair: false,
      feature: options.feature,
    },
  });

  const firstValidation = runValidationGuardrail(
    firstResponse.content,
    1,
    options.validate,
  );
  if (firstValidation.ok && firstValidation.data) {
    return { data: firstValidation.data, attempts: 1 };
  }

  if (firstValidation.rejected) {
    throw new AiInvalidOutputError(
      options.rejectedErrorMessage ??
        firstValidation.errorSummary ??
        options.retryExhaustedMessage,
    );
  }

  options.logger?.warn(
    `${options.name} first attempt invalid (${firstValidation.errorSummary}), retrying once`,
  );

  const repairPrompt = options.buildRepairPrompt(
    options.userPrompt,
    firstResponse.content,
    firstValidation.errorSummary ?? 'Schema validation failed',
  );
  const secondResponse = await llmClient.completeJson({
    systemPrompt: options.systemPrompt,
    userPrompt: repairPrompt,
    timeoutMs: options.timeoutMs,
    traceName: `${options.name}.repair-retry`,
    traceMetadata: {
      attempt: 2,
      repair: true,
      feature: options.feature,
    },
  });

  const secondValidation = runValidationGuardrail(
    secondResponse.content,
    2,
    options.validate,
  );
  if (secondValidation.ok && secondValidation.data) {
    return { data: secondValidation.data, attempts: 2 };
  }

  throw new AiInvalidOutputError(
    secondValidation.errorSummary ?? options.retryExhaustedMessage,
  );
}

function runValidationGuardrail<T>(
  rawContent: string,
  attempt: number,
  validate: (raw: string) => StructuredValidationResult<T>,
): StructuredValidationResult<T> {
  return startActiveObservation(
    'validate-schema',
    (guardrail) => {
      guardrail.update({
        input: { attempt, rawLength: rawContent.length },
      });
      const result = validate(rawContent);
      guardrail.update({
        output: {
          ok: result.ok,
          rejected: Boolean(result.rejected),
          errorSummary: result.errorSummary ?? null,
        },
        level: result.ok ? 'DEFAULT' : attempt === 1 ? 'WARNING' : 'ERROR',
        ...(result.errorSummary ? { statusMessage: result.errorSummary } : {}),
      });
      return result;
    },
    { asType: 'guardrail' },
  );
}
