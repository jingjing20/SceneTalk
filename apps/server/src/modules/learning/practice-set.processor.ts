import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PracticeSetExecutorService } from './practice-set.executor';
import {
  PRACTICE_SET_QUEUE,
  PracticeSetJobPayload,
} from './practice-set.queue';

@Processor(PRACTICE_SET_QUEUE)
export class PracticeSetProcessor extends WorkerHost {
  constructor(private readonly executor: PracticeSetExecutorService) {
    super();
  }

  async process(job: Job<PracticeSetJobPayload>): Promise<void> {
    await this.executor.execute(job.data.practiceSetId);
  }
}
