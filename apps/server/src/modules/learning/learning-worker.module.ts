import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import { LessonMaterialExecutorService } from './lesson-material.executor';
import { LessonMaterialProcessor } from './lesson-material.processor';
import { LESSON_MATERIAL_QUEUE } from './lesson-material.queue';

@Module({
  imports: [
    BullModule.registerQueue({ name: LESSON_MATERIAL_QUEUE }),
  ],
  providers: [
    MasteryDerivationService,
    LessonMaterialExecutorService,
    LessonMaterialProcessor,
  ],
  exports: [LessonMaterialExecutorService],
})
export class LearningWorkerModule {}
