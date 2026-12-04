import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ReviewModule } from '../review/review.module';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';
import { LESSON_MATERIAL_QUEUE } from './lesson-material.queue';
import { PRACTICE_SET_QUEUE } from './practice-set.queue';
import { PracticeController } from './practice.controller';
import { PracticeService } from './practice.service';

@Module({
  imports: [
    AuthModule,
    ReviewModule,
    BullModule.registerQueue(
      { name: LESSON_MATERIAL_QUEUE },
      { name: PRACTICE_SET_QUEUE },
    ),
  ],
  controllers: [LearningController, PracticeController],
  providers: [LearningService, PracticeService],
  exports: [LearningService, PracticeService],
})
export class LearningModule {}
