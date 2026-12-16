import { Injectable } from '@nestjs/common';
import { startActiveObservation } from '@langfuse/tracing';
import { getEnv } from '../config/env';
import { AiProviderError, AiTimeoutError } from './ai-errors';
import {
  LlmClient,
  LlmCompletionRequest,
  LlmCompletionResponse,
} from './llm-client.interface';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_TEMPERATURE = 0.4;

interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

@Injectable()
export class OpenAiCompatibleLlmClient implements LlmClient {
  async completeJson(request: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    const env = getEnv();
    const baseUrl = env.LLM_BASE_URL.replace(/\/+$/, '');
    const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const messages = [
      { role: 'system', content: request.systemPrompt },
      { role: 'user', content: request.userPrompt },
    ];

    return startActiveObservation(
      request.traceName ?? 'llm-complete-json',
      async (generation) => {
        generation.update({
          model: env.LLM_MODEL,
          modelParameters: {
            temperature: DEFAULT_TEMPERATURE,
            response_format: 'json_object',
            timeoutMs,
          },
          input: messages,
          metadata: {
            baseUrl,
            ...(request.traceMetadata ?? {}),
          },
        });

        try {
          const result = await this.executeRequest(
            baseUrl,
            env.LLM_API_KEY,
            env.LLM_MODEL,
            messages,
            timeoutMs,
          );
          generation.update({
            model: result.model,
            output: { role: 'assistant', content: result.content },
            ...(result.usageDetails ? { usageDetails: result.usageDetails } : {}),
          });
          return {
            content: result.content,
            model: result.model,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
          };
        } catch (error) {
          generation.update({
            level: 'ERROR',
            statusMessage: error instanceof Error ? error.message : String(error),
            metadata: {
              errorType: error instanceof Error ? error.name : 'UnknownError',
            },
          });
          throw error;
        }
      },
      { asType: 'generation' },
    );
  }

  private async executeRequest(
    baseUrl: string,
    apiKey: string,
    configuredModel: string,
    messages: Array<{ role: string; content: string }>,
    timeoutMs: number,
  ): Promise<
    LlmCompletionResponse & { usageDetails?: Record<string, number> }
  > {
    if (!apiKey) {
      throw new AiProviderError('LLM_API_KEY is not configured');
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: configuredModel,
          temperature: DEFAULT_TEMPERATURE,
          response_format: { type: 'json_object' },
          messages,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (this.isTimeoutError(error)) {
        throw new AiTimeoutError(`LLM request exceeded ${timeoutMs}ms`);
      }
      throw new AiProviderError(
        error instanceof Error ? error.message : 'Network error calling LLM provider',
      );
    }

    if (!response.ok) {
      throw new AiProviderError(`LLM provider returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as OpenAiChatResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new AiProviderError('LLM provider returned empty content');
    }

    const promptTokens = payload.usage?.prompt_tokens;
    const completionTokens = payload.usage?.completion_tokens;
    const totalTokens = payload.usage?.total_tokens;

    return {
      content,
      model: payload.model ?? configuredModel,
      promptTokens,
      completionTokens,
      usageDetails: buildUsageDetails(promptTokens, completionTokens, totalTokens),
    };
  }

  private isTimeoutError(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }
    return error.name === 'TimeoutError' || error.name === 'AbortError';
  }
}

function buildUsageDetails(
  promptTokens?: number,
  completionTokens?: number,
  totalTokens?: number,
): Record<string, number> | undefined {
  const usage: Record<string, number> = {};
  if (typeof promptTokens === 'number' && Number.isFinite(promptTokens)) {
    usage.input = promptTokens;
  }
  if (typeof completionTokens === 'number' && Number.isFinite(completionTokens)) {
    usage.output = completionTokens;
  }
  if (typeof totalTokens === 'number' && Number.isFinite(totalTokens)) {
    usage.total = totalTokens;
  } else if (usage.input !== undefined && usage.output !== undefined) {
    usage.total = usage.input + usage.output;
  }
  return Object.keys(usage).length > 0 ? usage : undefined;
}
