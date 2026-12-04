import { Global, Module } from '@nestjs/common';
import { AiQuotaService } from './ai-quota.service';
import { LessonMaterialGeneratorService } from './lesson-material-generator.service';
import { LLM_CLIENT_TOKEN } from './llm-client.interface';
import { OpenAiCompatibleLlmClient } from './openai-compatible-llm.client';
import { PracticeEvaluatorService } from './practice-evaluator.service';
import { PracticeSetGeneratorService } from './practice-set-generator.service';
import { ScenarioPlanGeneratorService } from './scenario-plan-generator.service';

@Global()
@Module({
  providers: [
    AiQuotaService,
    ScenarioPlanGeneratorService,
    LessonMaterialGeneratorService,
    PracticeSetGeneratorService,
    PracticeEvaluatorService,
    {
      provide: LLM_CLIENT_TOKEN,
      useClass: OpenAiCompatibleLlmClient,
    },
  ],
  exports: [
    LLM_CLIENT_TOKEN,
    AiQuotaService,
    ScenarioPlanGeneratorService,
    LessonMaterialGeneratorService,
    PracticeSetGeneratorService,
    PracticeEvaluatorService,
  ],
})
export class AiModule {}
