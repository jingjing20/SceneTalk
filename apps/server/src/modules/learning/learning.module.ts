import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ReviewModule } from '../review/review.module';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';
import { LESSON_MATERIAL_QUEUE } from './lesson-material.queue';

@Module({
  imports: [
    AuthModule,
    ReviewModule,
    BullModule.registerQueue({ name: LESSON_MATERIAL_QUEUE }),
  ],
  controllers: [LearningController],
  providers: [LearningService],
  exports: [LearningService],
})
export class LearningModule {}
