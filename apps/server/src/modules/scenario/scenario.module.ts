import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SCENARIO_PLAN_QUEUE } from './scenario-plan.queue';
import { ScenarioController } from './scenario.controller';
import { ScenarioService } from './scenario.service';

@Module({
  imports: [
    AuthModule,
    BullModule.registerQueue({ name: SCENARIO_PLAN_QUEUE }),
  ],
  controllers: [ScenarioController],
  providers: [ScenarioService],
  exports: [ScenarioService],
})
export class ScenarioModule {}
