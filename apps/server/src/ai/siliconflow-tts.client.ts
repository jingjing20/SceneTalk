import { Injectable, Logger } from '@nestjs/common';
import { startActiveObservation } from '@langfuse/tracing';
import { getEnv } from '../config/env';
import { runInPropagatedTraceScope } from '../infra/observability/langfuse';
import { TtsProviderError, TtsTimeoutError } from './ai-errors';
import {
  TtsClient,
  TtsSynthesizeOptions,
  TtsSynthesizeResult,
} from './tts-client.interface';

const DEFAULT_TTS_TIMEOUT_MS = 12_000;
const MAX_ERROR_SNIPPET_LENGTH = 240;

export interface TtsProviderConfig {
  provider: 'siliconflow';
  baseUrl: string;
  apiKey: string;
  apiKeyVariable: 'SILICONFLOW_API_KEY';
  model: string;
  voice: string;
}

export function getTtsProviderConfig(): TtsProviderConfig {
  const env = getEnv();
  return {
    provider: 'siliconflow',
    baseUrl: env.SILICONFLOW_TTS_BASE_URL,
    apiKey: env.SILICONFLOW_API_KEY,
    apiKeyVariable: 'SILICONFLOW_API_KEY',
    model: env.SILICONFLOW_TTS_MODEL,
    voice: env.SILICONFLOW_TTS_VOICE,
  };
}

@Injectable()
export class SiliconFlowTtsClient implements TtsClient {
  private readonly logger = new Logger(SiliconFlowTtsClient.name);

  async synthesize(
    text: string,
    options?: TtsSynthesizeOptions,
  ): Promise<TtsSynthesizeResult> {
    const config = getTtsProviderConfig();
    const voice = options?.voice || config.voice;
    const speed = options?.speed ?? 1.0;

    return runInPropagatedTraceScope(
      {
        traceName: 'synthesize-speech',
        tags: ['tts'],
        metadata: { feature: 'tts', provider: config.provider },
      },
      () =>
        startActiveObservation(
          'synthesize-speech',
          async (span) => {
            span.update({
              input: {
                text,
                textLength: text.length,
                voice,
                speed,
              },
              metadata: {
                feature: 'tts',
                provider: config.provider,
                model: config.model,
              },
            });
            try {
              const result = await this.executeSynthesize(
                config,
                text,
                voice,
                speed,
              );
              span.update({
                output: {
                  mimeType: result.mimeType,
                  audioBytes: result.audioBuffer.length,
                  model: config.model,
                },
              });
              return result;
            } catch (error) {
              span.update({
                level: 'ERROR',
                statusMessage:
                  error instanceof Error ? error.message : String(error),
                metadata: {
                  errorType:
                    error instanceof Error ? error.name : 'UnknownError',
                },
              });
              throw error;
            }
          },
          { asType: 'tool' },
        ),
    );
  }

  private async executeSynthesize(
    config: TtsProviderConfig,
    text: string,
    voice: string,
    speed: number,
  ): Promise<TtsSynthesizeResult> {
    if (!config.apiKey) {
      this.logger.error(
        `TTS config error: provider=${config.provider} model=${config.model} missing=${config.apiKeyVariable}`,
      );
      throw new TtsProviderError(`${config.apiKeyVariable} is not configured`);
    }

    const startedAt = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, '');

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/audio/speech`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          input: text,
          voice,
          response_format: 'mp3',
          speed,
        }),
        signal: AbortSignal.timeout(DEFAULT_TTS_TIMEOUT_MS),
      });
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      if (this.isTimeoutError(error)) {
        this.logger.warn(
          `TTS timeout: provider=${config.provider} model=${config.model} textLen=${text.length} latencyMs=${latencyMs}`,
        );
        throw new TtsTimeoutError(`TTS request exceeded ${DEFAULT_TTS_TIMEOUT_MS}ms`);
      }
      const message =
        error instanceof Error ? error.message : 'Network error calling TTS provider';
      this.logger.warn(
        `TTS network error: provider=${config.provider} model=${config.model} textLen=${text.length} latencyMs=${latencyMs} error=${message}`,
      );
      throw new TtsProviderError(message);
    }

    if (!response.ok) {
      const latencyMs = Date.now() - startedAt;
      const snippet = await this.readErrorSnippet(response);
      this.logger.warn(
        `TTS HTTP error: provider=${config.provider} model=${config.model} status=${response.status} latencyMs=${latencyMs}${snippet ? ` detail=${snippet}` : ''}`,
      );
      throw new TtsProviderError(`TTS provider returned HTTP ${response.status}`);
    }

    let audioBuffer: Buffer;
    try {
      audioBuffer = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      if (this.isTimeoutError(error)) {
        this.logger.warn(
          `TTS body timeout: provider=${config.provider} model=${config.model} latencyMs=${latencyMs}`,
        );
        throw new TtsTimeoutError(`TTS request exceeded ${DEFAULT_TTS_TIMEOUT_MS}ms`);
      }
      throw new TtsProviderError('Failed to read TTS audio stream');
    }

    const latencyMs = Date.now() - startedAt;
    if (audioBuffer.length === 0) {
      this.logger.warn(
        `TTS empty audio: provider=${config.provider} model=${config.model} latencyMs=${latencyMs}`,
      );
      throw new TtsProviderError('TTS provider returned empty audio');
    }

    const mimeType =
      response.headers.get('content-type')?.split(';')[0]?.trim() || 'audio/mpeg';

    this.logger.log(
      `TTS succeeded: provider=${config.provider} model=${config.model} speed=${speed} textLen=${text.length} bytes=${audioBuffer.length} latencyMs=${latencyMs}`,
    );

    return {
      audioBuffer,
      mimeType,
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
}
