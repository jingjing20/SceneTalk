import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { LessonMaterialExecutorService } from './lesson-material.executor';
import { LessonMaterialProcessor } from './lesson-material.processor';
import { LESSON_MATERIAL_QUEUE } from './lesson-material.queue';
import { PracticeSetExecutorService } from './practice-set.executor';
import { PracticeSetProcessor } from './practice-set.processor';
import { PRACTICE_SET_QUEUE } from './practice-set.queue';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: LESSON_MATERIAL_QUEUE },
      { name: PRACTICE_SET_QUEUE },
    ),
  ],
  providers: [
    LessonMaterialExecutorService,
    LessonMaterialProcessor,
    PracticeSetExecutorService,
    PracticeSetProcessor,
  ],
  exports: [LessonMaterialExecutorService, PracticeSetExecutorService],
})
export class LearningWorkerModule {}
