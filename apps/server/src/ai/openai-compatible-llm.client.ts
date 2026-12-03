import { Injectable } from '@nestjs/common';
import { getEnv } from '../config/env';
import { AiProviderError, AiTimeoutError } from './ai-errors';
import {
  LlmClient,
  LlmCompletionRequest,
  LlmCompletionResponse,
} from './llm-client.interface';

const DEFAULT_TIMEOUT_MS = 30_000;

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
  };
}

@Injectable()
export class OpenAiCompatibleLlmClient implements LlmClient {
  async completeJson(request: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    const env = getEnv();
    if (!env.LLM_API_KEY) {
      throw new AiProviderError('LLM_API_KEY is not configured');
    }

    const baseUrl = env.LLM_BASE_URL.replace(/\/+$/, '');
    const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.LLM_MODEL,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: request.systemPrompt },
            { role: 'user', content: request.userPrompt },
          ],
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

    return {
      content,
      model: payload.model ?? env.LLM_MODEL,
      promptTokens: payload.usage?.prompt_tokens,
      completionTokens: payload.usage?.completion_tokens,
    };
  }

  private isTimeoutError(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }
    return error.name === 'TimeoutError' || error.name === 'AbortError';
  }
}
