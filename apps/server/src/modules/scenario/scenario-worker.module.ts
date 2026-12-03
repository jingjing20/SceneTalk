import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ScenarioPlanExecutorService } from './scenario-plan.executor';
import { ScenarioPlanProcessor } from './scenario-plan.processor';
import { SCENARIO_PLAN_QUEUE } from './scenario-plan.queue';

@Module({
  imports: [BullModule.registerQueue({ name: SCENARIO_PLAN_QUEUE })],
  providers: [ScenarioPlanExecutorService, ScenarioPlanProcessor],
  exports: [ScenarioPlanExecutorService],
})
export class ScenarioWorkerModule {}
