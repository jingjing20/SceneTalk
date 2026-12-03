import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { LessonMaterialExecutorService } from './lesson-material.executor';
import {
  LESSON_MATERIAL_QUEUE,
  LessonMaterialJobPayload,
} from './lesson-material.queue';

@Processor(LESSON_MATERIAL_QUEUE)
export class LessonMaterialProcessor extends WorkerHost {
  constructor(private readonly executor: LessonMaterialExecutorService) {
    super();
  }

  async process(job: Job<LessonMaterialJobPayload>): Promise<void> {
    await this.executor.execute(job.data.materialId);
  }
}
