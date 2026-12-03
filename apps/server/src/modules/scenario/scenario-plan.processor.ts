import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { ScenarioPlanExecutorService } from './scenario-plan.executor';
import {
  SCENARIO_PLAN_QUEUE,
  ScenarioPlanJobPayload,
} from './scenario-plan.queue';

@Processor(SCENARIO_PLAN_QUEUE)
export class ScenarioPlanProcessor extends WorkerHost {
  constructor(private readonly executor: ScenarioPlanExecutorService) {
    super();
  }

  async process(job: Job<ScenarioPlanJobPayload>): Promise<void> {
    await this.executor.execute(job.data.pathId);
  }
}
