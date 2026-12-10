import { HttpStatus } from '@nestjs/common';
import { resetEnvCacheForTest } from '../config/env';
import { AiQuotaService } from './ai-quota.service';

describe('AiQuotaService', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-for-quota',
      AI_DAILY_REQUEST_LIMIT: '2',
      TTS_DAILY_REQUEST_LIMIT: '1',
    });
    resetEnvCacheForTest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetEnvCacheForTest();
  });

  const createService = () => {
    const counters = new Map<string, number>();
    const redisClient = {
      status: 'ready',
      connect: jest.fn().mockResolvedValue(undefined),
      incr: jest.fn(async (key: string) => {
        const next = (counters.get(key) ?? 0) + 1;
        counters.set(key, next);
        return next;
      }),
      expire: jest.fn().mockResolvedValue(1),
    };
    const redis = { getClient: () => redisClient };
    return {
      counters,
      redisClient,
      service: new AiQuotaService(redis as any),
    };
  };

  it('isolates TTS daily quota from core AI daily quota', async () => {
    const { service } = createService();

    await service.assertAndConsumeTts();
    await expect(service.assertAndConsumeTts()).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
      response: { code: 'TTS_QUOTA_EXCEEDED' },
    });

    await service.assertAndConsume();
    await service.assertAndConsume();
    await expect(service.assertAndConsume()).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
      response: { code: 'AI_QUOTA_EXCEEDED' },
    });
  });
});
