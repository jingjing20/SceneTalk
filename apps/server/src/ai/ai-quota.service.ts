import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { getEnv } from '../config/env';
import { RedisService } from '../infra/redis/redis.service';

const QUOTA_TTL_SECONDS = 60 * 60 * 48;

@Injectable()
export class AiQuotaService {
  constructor(private readonly redis: RedisService) {}

  async assertAndConsume(): Promise<void> {
    const limit = getEnv().AI_DAILY_REQUEST_LIMIT;
    if (limit <= 0) {
      throw new HttpException(
        { code: 'AI_QUOTA_EXCEEDED', message: 'Daily AI request quota exceeded' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const client = this.redis.getClient();
    if (client.status === 'wait') {
      await client.connect();
    }

    const key = this.todayKey();
    const current = await client.incr(key);
    if (current === 1) {
      await client.expire(key, QUOTA_TTL_SECONDS);
    }

    if (current > limit) {
      throw new HttpException(
        { code: 'AI_QUOTA_EXCEEDED', message: 'Daily AI request quota exceeded' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private todayKey(): string {
    const today = new Date().toISOString().slice(0, 10);
    return `scenetalk:ai:quota:${today}`;
  }
}
