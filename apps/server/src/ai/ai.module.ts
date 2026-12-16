import { Global, Module } from '@nestjs/common';
import { LangfuseLifecycleService } from '../infra/observability/langfuse-lifecycle.service';
import { AiQuotaService } from './ai-quota.service';
import { ConversationCoachService } from './conversation-coach.service';
import { LessonMaterialGeneratorService } from './lesson-material-generator.service';
import { LLM_CLIENT_TOKEN } from './llm-client.interface';
import { OpenAiCompatibleLlmClient } from './openai-compatible-llm.client';
import { OpenAiCompatibleSttClient } from './openai-compatible-stt.client';
import { PracticeEvaluatorService } from './practice-evaluator.service';
import { ReviewPromptGeneratorService } from './review-prompt-generator.service';
import { ScenarioPlanGeneratorService } from './scenario-plan-generator.service';
import { SiliconFlowTtsClient } from './siliconflow-tts.client';
import { SpeechTranscriptionService } from './speech-transcription.service';
import { STT_CLIENT_TOKEN } from './stt-client.interface';
import { TTS_CLIENT_TOKEN } from './tts-client.interface';

@Global()
@Module({
  providers: [
    LangfuseLifecycleService,
    AiQuotaService,
    ScenarioPlanGeneratorService,
    LessonMaterialGeneratorService,
    PracticeEvaluatorService,
    ConversationCoachService,
    ReviewPromptGeneratorService,
    SpeechTranscriptionService,
    {
      provide: LLM_CLIENT_TOKEN,
      useClass: OpenAiCompatibleLlmClient,
    },
    {
      provide: STT_CLIENT_TOKEN,
      useClass: OpenAiCompatibleSttClient,
    },
    {
      provide: TTS_CLIENT_TOKEN,
      useClass: SiliconFlowTtsClient,
    },
  ],
  exports: [
    LLM_CLIENT_TOKEN,
    STT_CLIENT_TOKEN,
    TTS_CLIENT_TOKEN,
    AiQuotaService,
    ScenarioPlanGeneratorService,
    LessonMaterialGeneratorService,
    PracticeEvaluatorService,
    ConversationCoachService,
    ReviewPromptGeneratorService,
    SpeechTranscriptionService,
  ],
})
export class AiModule {}
