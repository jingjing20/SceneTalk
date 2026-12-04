import { Global, Module } from '@nestjs/common';
import { AiQuotaService } from './ai-quota.service';
import { ConversationCoachService } from './conversation-coach.service';
import { LessonMaterialGeneratorService } from './lesson-material-generator.service';
import { LLM_CLIENT_TOKEN } from './llm-client.interface';
import { OpenAiCompatibleLlmClient } from './openai-compatible-llm.client';
import { OpenAiCompatibleSttClient } from './openai-compatible-stt.client';
import { PracticeEvaluatorService } from './practice-evaluator.service';
import { PracticeSetGeneratorService } from './practice-set-generator.service';
import { ReviewPromptGeneratorService } from './review-prompt-generator.service';
import { ScenarioPlanGeneratorService } from './scenario-plan-generator.service';
import { STT_CLIENT_TOKEN } from './stt-client.interface';

@Global()
@Module({
  providers: [
    AiQuotaService,
    ScenarioPlanGeneratorService,
    LessonMaterialGeneratorService,
    PracticeSetGeneratorService,
    PracticeEvaluatorService,
    ConversationCoachService,
    ReviewPromptGeneratorService,
    {
      provide: LLM_CLIENT_TOKEN,
      useClass: OpenAiCompatibleLlmClient,
    },
    {
      provide: STT_CLIENT_TOKEN,
      useClass: OpenAiCompatibleSttClient,
    },
  ],
  exports: [
    LLM_CLIENT_TOKEN,
    STT_CLIENT_TOKEN,
    AiQuotaService,
    ScenarioPlanGeneratorService,
    LessonMaterialGeneratorService,
    PracticeSetGeneratorService,
    PracticeEvaluatorService,
    ConversationCoachService,
    ReviewPromptGeneratorService,
  ],
})
export class AiModule {}
