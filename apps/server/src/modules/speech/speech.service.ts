import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { z } from 'zod';
import { TtsProviderError, TtsTimeoutError } from '../../ai/ai-errors';
import { AiQuotaService } from '../../ai/ai-quota.service';
import { getTtsProviderConfig } from '../../ai/siliconflow-tts.client';
import { TTS_CLIENT_TOKEN, TtsClient } from '../../ai/tts-client.interface';
import { RedisService } from '../../infra/redis/redis.service';

const TTS_CACHE_TTL_SECONDS = 60 * 60 * 24 * 7;
const MAX_CACHED_AUDIO_BYTES = 1024 * 1024;

const synthesizeSpeechSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, '请提供需要朗读的文本')
    .max(500, '单次朗读文本不能超过 500 个字符'),
  speed: z.enum(['normal', 'slow']).optional().default('normal'),
});

export type SpeechSpeedMode = 'normal' | 'slow';

export interface SynthesizeSpeechResult {
  audioBuffer: Buffer;
  mimeType: string;
  cache: 'hit' | 'miss';
}

@Injectable()
export class SpeechService {
  private readonly logger = new Logger(SpeechService.name);

  constructor(
    private readonly aiQuota: AiQuotaService,
    private readonly redis: RedisService,
    @Inject(TTS_CLIENT_TOKEN) private readonly ttsClient: TtsClient,
  ) {}

  async synthesize(body: unknown): Promise<SynthesizeSpeechResult> {
    const parsed = synthesizeSpeechSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const { text, speed } = parsed.data;
    const numericSpeed = speed === 'slow' ? 0.8 : 1.0;
    const config = getTtsProviderConfig();
    const cacheKey = this.buildCacheKey(config.model, config.voice, speed, text);

    const cached = await this.readCache(cacheKey);
    if (cached) {
      return {
        audioBuffer: cached,
        mimeType: 'audio/mpeg',
        cache: 'hit',
      };
    }

    await this.aiQuota.assertAndConsumeTts();

    let result;
    try {
      result = await this.ttsClient.synthesize(text, {
        voice: config.voice,
        speed: numericSpeed,
      });
    } catch (error) {
      if (error instanceof TtsTimeoutError) {
        throw new HttpException(
          { code: 'TTS_TIMEOUT', message: '语音合成超时，请重试' },
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      if (error instanceof TtsProviderError) {
        throw new HttpException(
          { code: 'TTS_PROVIDER_ERROR', message: '语音合成服务暂时不可用' },
          HttpStatus.BAD_GATEWAY,
        );
      }
      throw new HttpException(
        { code: 'TTS_PROVIDER_ERROR', message: '语音合成失败' },
        HttpStatus.BAD_GATEWAY,
      );
    }

    if (result.audioBuffer.length <= MAX_CACHED_AUDIO_BYTES) {
      await this.writeCache(cacheKey, result.audioBuffer);
    }

    return {
      audioBuffer: result.audioBuffer,
      mimeType: result.mimeType || 'audio/mpeg',
      cache: 'miss',
    };
  }

  private buildCacheKey(
    model: string,
    voice: string,
    speed: SpeechSpeedMode,
    text: string,
  ): string {
    const hash = createHash('sha256')
      .update(`${model}|${voice}|${speed}|${text}`)
      .digest('hex');
    return `scenetalk:tts:v1:${hash}`;
  }

  private async readCache(key: string): Promise<Buffer | null> {
    try {
      const client = this.redis.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }
      const encoded = await client.get(key);
      if (!encoded) {
        return null;
      }
      const buf = Buffer.from(encoded, 'base64');
      return buf.length > 0 ? buf : null;
    } catch (error) {
      this.logger.warn(
        `Failed to read TTS cache: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  private async writeCache(key: string, buffer: Buffer): Promise<void> {
    try {
      const client = this.redis.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.set(
        key,
        buffer.toString('base64'),
        'EX',
        TTS_CACHE_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to write TTS cache: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
