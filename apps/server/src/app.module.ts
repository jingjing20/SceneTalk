import { DynamicModule, Module } from '@nestjs/common';
import { AppRole } from './config/env';
import { AiModule } from './ai/ai.module';
import { PrismaModule } from './infra/prisma/prisma.module';
import { QueueModule } from './infra/queue/queue.module';
import { RedisModule } from './infra/redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { ConversationModule } from './modules/conversation/conversation.module';
import { HealthModule } from './modules/health/health.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { LearningModule } from './modules/learning/learning.module';
import { LearningWorkerModule } from './modules/learning/learning-worker.module';
import { ProfileModule } from './modules/profile/profile.module';
import { ReviewModule } from './modules/review/review.module';
import { ScenarioModule } from './modules/scenario/scenario.module';
import { ScenarioWorkerModule } from './modules/scenario/scenario-worker.module';
import { SpeechModule } from './modules/speech/speech.module';

@Module({})
export class AppModule {
  static forRoot(role: AppRole): DynamicModule {
    const apiModules =
      role === 'all' || role === 'api'
        ? [
            HealthModule,
            AuthModule,
            ProfileModule,
            ScenarioModule,
            LearningModule,
            ConversationModule,
            ReviewModule,
            KnowledgeModule,
            SpeechModule,
          ]
        : [];
    const workerModules =
      role === 'all' || role === 'worker'
        ? [ScenarioWorkerModule, LearningWorkerModule]
        : [];

    return {
      module: AppModule,
      imports: [PrismaModule, RedisModule, QueueModule, AiModule, ...apiModules, ...workerModules],
    };
  }
}
