import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';

export interface DependencyHealth {
  database: 'up' | 'down';
  redis: 'up' | 'down';
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  timestamp: string;
  dependencies: DependencyHealth;
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async check(): Promise<HealthReport> {
    const [dbUp, redisUp] = await Promise.all([
      this.prisma.ping().catch(() => false),
      this.redis.ping().catch(() => false),
    ]);

    const dependencies: DependencyHealth = {
      database: dbUp ? 'up' : 'down',
      redis: redisUp ? 'up' : 'down',
    };

    return {
      status: dbUp && redisUp ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      dependencies,
    };
  }
}
