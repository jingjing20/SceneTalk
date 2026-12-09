import { Injectable, Logger } from '@nestjs/common';
import { getEnv } from '../config/env';
import {
  SttEmptyTranscriptError,
  SttProviderError,
  SttTimeoutError,
} from './ai-errors';
import {
  SttClient,
  SttTranscribeRequest,
  SttTranscribeResult,
} from './stt-client.interface';

const DEFAULT_STT_TIMEOUT_MS = 20_000;
const MAX_TRANSIENT_RETRIES = 1;
const MAX_ERROR_SNIPPET_LENGTH = 240;

export interface SttProviderConfig {
  provider: 'siliconflow';
  baseUrl: string;
  apiKey: string;
  apiKeyVariable: 'SILICONFLOW_API_KEY';
  model: string;
}

export function getSttProviderConfig(): SttProviderConfig {
  const env = getEnv();
  return {
    provider: 'siliconflow',
    baseUrl: env.SILICONFLOW_STT_BASE_URL,
    apiKey: env.SILICONFLOW_API_KEY,
    apiKeyVariable: 'SILICONFLOW_API_KEY',
    model: env.SILICONFLOW_STT_MODEL,
  };
}

@Injectable()
export class OpenAiCompatibleSttClient implements SttClient {
  private readonly logger = new Logger(OpenAiCompatibleSttClient.name);

  async transcribe(request: SttTranscribeRequest): Promise<SttTranscribeResult> {
    const config = getSttProviderConfig();
    if (!config.apiKey) {
      this.logger.error(
        `STT config error: provider=${config.provider} model=${config.model} missing=${config.apiKeyVariable}`,
      );
      throw new SttProviderError(`${config.apiKeyVariable} is not configured`);
    }

    const timeoutMs = request.timeoutMs ?? DEFAULT_STT_TIMEOUT_MS;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
      try {
        return await this.sendRequest(config, request, timeoutMs, attempt + 1);
      } catch (error) {
        if (!this.isRetryableError(error) || attempt === MAX_TRANSIENT_RETRIES) {
          throw error;
        }
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `Retrying STT request: provider=${config.provider} model=${config.model} nextAttempt=${attempt + 2}`,
        );
      }
    }

    throw lastError ?? new SttProviderError('STT request failed');
  }

  private async sendRequest(
    config: SttProviderConfig,
    request: SttTranscribeRequest,
    timeoutMs: number,
    attemptNumber: number,
  ): Promise<SttTranscribeResult> {
    const startedAt = Date.now();
    const formData = new FormData();
    const audioBlob = new Blob([new Uint8Array(request.audioBuffer)], {
      type: request.mimeType,
    });
    formData.append('file', audioBlob, request.filename);
    formData.append('model', config.model);

    const baseUrl = config.baseUrl.replace(/\/+$/, '');
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.apiKey}` },
        body: formData,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      if (this.isTimeoutError(error)) {
        this.logger.warn(
          `STT timeout: provider=${config.provider} model=${config.model} attempt=${attemptNumber} timeoutMs=${timeoutMs} latencyMs=${latencyMs}`,
        );
        throw new SttTimeoutError(`STT request exceeded ${timeoutMs}ms`);
      }
      const message =
        error instanceof Error ? error.message : 'Network error calling STT provider';
      this.logger.warn(
        `STT network error: provider=${config.provider} model=${config.model} attempt=${attemptNumber} latencyMs=${latencyMs} error=${message}`,
      );
      const err = new SttProviderError(message);
      (err as RetryableError).retryable = true;
      throw err;
    }

    if (!response.ok) {
      const latencyMs = Date.now() - startedAt;
      const errorSnippet = await this.readErrorSnippet(response);
      this.logger.warn(
        `STT HTTP error: provider=${config.provider} model=${config.model} attempt=${attemptNumber} status=${response.status} latencyMs=${latencyMs}${errorSnippet ? ` detail=${errorSnippet}` : ''}`,
      );
      const err = new SttProviderError(`STT provider returned HTTP ${response.status}`);
      if (response.status === 429 || response.status >= 500) {
        (err as RetryableError).retryable = true;
      }
      throw err;
    }

    const payload: unknown = await response.json().catch((error: unknown) => {
      const latencyMs = Date.now() - startedAt;
      if (this.isTimeoutError(error)) {
        this.logger.warn(
          `STT response timeout: provider=${config.provider} model=${config.model} attempt=${attemptNumber} timeoutMs=${timeoutMs} latencyMs=${latencyMs}`,
        );
        throw new SttTimeoutError(`STT request exceeded ${timeoutMs}ms`);
      }
      this.logger.warn(
        `STT invalid JSON: provider=${config.provider} model=${config.model} attempt=${attemptNumber} latencyMs=${latencyMs}`,
      );
      throw new SttProviderError('STT provider returned invalid JSON');
    });

    const latencyMs = Date.now() - startedAt;
    if (!payload || typeof payload !== 'object') {
      this.logger.warn(
        `STT invalid payload: provider=${config.provider} model=${config.model} attempt=${attemptNumber} latencyMs=${latencyMs}`,
      );
      throw new SttProviderError('STT provider returned an invalid response');
    }

    const transcript =
      'text' in payload && typeof payload.text === 'string'
        ? payload.text.trim()
        : '';
    if (!transcript) {
      this.logger.warn(
        `STT empty transcript: provider=${config.provider} model=${config.model} attempt=${attemptNumber} latencyMs=${latencyMs}`,
      );
      throw new SttEmptyTranscriptError();
    }

    this.logger.log(
      `STT succeeded: provider=${config.provider} model=${config.model} attempt=${attemptNumber} latencyMs=${latencyMs}`,
    );

    return {
      transcript,
      model: config.model,
    };
  }

  private async readErrorSnippet(response: Response): Promise<string> {
    const raw = await response.text().catch(() => '');
    const normalized = raw.replace(/\s+/g, ' ').trim();
    if (!normalized) {
      return '';
    }
    return normalized.length > MAX_ERROR_SNIPPET_LENGTH
      ? `${normalized.slice(0, MAX_ERROR_SNIPPET_LENGTH)}...`
      : normalized;
  }

  private isTimeoutError(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }
    return error.name === 'TimeoutError' || error.name === 'AbortError';
  }

  private isRetryableError(error: unknown): boolean {
    return (
      error instanceof SttProviderError &&
      Boolean((error as RetryableError).retryable)
    );
  }
}

interface RetryableError extends SttProviderError {
  retryable?: boolean;
}
