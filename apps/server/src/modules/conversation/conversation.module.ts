import { Module } from '@nestjs/common';
import { ReviewModule } from '../review/review.module';
import { ConversationEvaluationService } from './conversation-evaluation.service';
import { ConversationController } from './conversation.controller';
import { ConversationService } from './conversation.service';
import { ScenarioExamService } from './scenario-exam.service';

@Module({
  imports: [ReviewModule],
  controllers: [ConversationController],
  providers: [
    ConversationService,
    ScenarioExamService,
    ConversationEvaluationService,
  ],
  exports: [ConversationService],
})
export class ConversationModule {}
