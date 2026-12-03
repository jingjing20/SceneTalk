import { DynamicModule, Module } from '@nestjs/common';
import { AppRole } from './config/env';
import { AiModule } from './ai/ai.module';
import { PrismaModule } from './infra/prisma/prisma.module';
import { QueueModule } from './infra/queue/queue.module';
import { RedisModule } from './infra/redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';

@Module({})
export class AppModule {
  static forRoot(role: AppRole): DynamicModule {
    const apiModules = role === 'all' || role === 'api' ? [HealthModule, AuthModule] : [];
    const workerModules: DynamicModule['imports'] = [];

    return {
      module: AppModule,
      imports: [PrismaModule, RedisModule, QueueModule, AiModule, ...apiModules, ...workerModules],
    };
  }
}
