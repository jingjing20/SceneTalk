import { PrismaService } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  it('returns ok when database and redis are both up', async () => {
    const prisma = { ping: jest.fn().mockResolvedValue(true) } as unknown as PrismaService;
    const redis = { ping: jest.fn().mockResolvedValue(true) } as unknown as RedisService;
    const service = new HealthService(prisma, redis);

    const report = await service.check();

    expect(report.status).toBe('ok');
    expect(report.dependencies).toEqual({ database: 'up', redis: 'up' });
  });

  it('returns degraded when redis is down', async () => {
    const prisma = { ping: jest.fn().mockResolvedValue(true) } as unknown as PrismaService;
    const redis = { ping: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) } as unknown as RedisService;
    const service = new HealthService(prisma, redis);

    const report = await service.check();

    expect(report.status).toBe('degraded');
    expect(report.dependencies).toEqual({ database: 'up', redis: 'down' });
  });
});
