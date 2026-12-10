import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { getEnv } from '../config/env';
import { RedisService } from '../infra/redis/redis.service';

const QUOTA_TTL_SECONDS = 60 * 60 * 48;

@Injectable()
export class AiQuotaService {
  constructor(private readonly redis: RedisService) {}

  async assertAndConsume(): Promise<void> {
    await this.consumeBucket(
      'scenetalk:ai:quota',
      getEnv().AI_DAILY_REQUEST_LIMIT,
      'AI_QUOTA_EXCEEDED',
      'Daily AI request quota exceeded',
    );
  }

  async assertAndConsumeTts(): Promise<void> {
    await this.consumeBucket(
      'scenetalk:tts:quota',
      getEnv().TTS_DAILY_REQUEST_LIMIT,
      'TTS_QUOTA_EXCEEDED',
      'Daily TTS request quota exceeded',
    );
  }

  private async consumeBucket(
    keyPrefix: string,
    limit: number,
    code: string,
    message: string,
  ): Promise<void> {
    if (limit <= 0) {
      throw new HttpException({ code, message }, HttpStatus.TOO_MANY_REQUESTS);
    }

    const client = this.redis.getClient();
    if (client.status === 'wait') {
      await client.connect();
    }

    const key = this.todayKey(keyPrefix);
    const current = await client.incr(key);
    if (current === 1) {
      await client.expire(key, QUOTA_TTL_SECONDS);
    }

    if (current > limit) {
      throw new HttpException({ code, message }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private todayKey(keyPrefix: string): string {
    const today = new Date().toISOString().slice(0, 10);
    return `${keyPrefix}:${today}`;
  }
}
