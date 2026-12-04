import { Injectable } from '@nestjs/common';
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
const VERBATIM_PROMPT =
  'Transcribe verbatim with exact spoken grammar and hesitations, without correcting errors.';

interface OpenAiTranscriptionResponse {
  text?: unknown;
  duration?: unknown;
}

@Injectable()
export class OpenAiCompatibleSttClient implements SttClient {
  async transcribe(request: SttTranscribeRequest): Promise<SttTranscribeResult> {
    const env = getEnv();
    if (!env.STT_API_KEY) {
      throw new SttProviderError('STT_API_KEY is not configured');
    }

    const baseUrl = env.STT_BASE_URL.replace(/\/+$/, '');
    const timeoutMs = request.timeoutMs ?? DEFAULT_STT_TIMEOUT_MS;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
      try {
        return await this.sendRequest(baseUrl, env.STT_API_KEY, env.STT_MODEL, request, timeoutMs);
      } catch (error) {
        if (!this.isRetryableError(error) || attempt === MAX_TRANSIENT_RETRIES) {
          throw error;
        }
        lastError = error instanceof Error ? error : new Error(String(error));
      }
    }

    throw lastError ?? new SttProviderError('STT request failed');
  }

  private async sendRequest(
    baseUrl: string,
    apiKey: string,
    model: string,
    request: SttTranscribeRequest,
    timeoutMs: number,
  ): Promise<SttTranscribeResult> {
    const formData = new FormData();
    const audioBlob = new Blob([new Uint8Array(request.audioBuffer)], {
      type: request.mimeType,
    });
    formData.append('file', audioBlob, request.filename);
    formData.append('model', model);
    formData.append('language', request.language ?? 'en');
    formData.append('temperature', '0');
    formData.append('response_format', 'verbose_json');
    formData.append('prompt', VERBATIM_PROMPT);

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: formData,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (this.isTimeoutError(error)) {
        throw new SttTimeoutError(`STT request exceeded ${timeoutMs}ms`);
      }
      const err = new SttProviderError(
        error instanceof Error ? error.message : 'Network error calling STT provider',
      );
      (err as RetryableError).retryable = true;
      throw err;
    }

    if (!response.ok) {
      const err = new SttProviderError(`STT provider returned HTTP ${response.status}`);
      if (response.status === 429 || response.status >= 500) {
        (err as RetryableError).retryable = true;
      }
      throw err;
    }

    const payload = (await response.json()) as OpenAiTranscriptionResponse;
    const transcript =
      typeof payload.text === 'string' ? payload.text.trim() : '';
    if (!transcript) {
      throw new SttEmptyTranscriptError();
    }

    const durationMs =
      typeof payload.duration === 'number' && Number.isFinite(payload.duration)
        ? Math.round(payload.duration * 1000)
        : undefined;

    return {
      transcript,
      durationMs,
      model,
    };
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
