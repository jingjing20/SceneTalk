import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  buildLessonMaterialRepairPrompt,
  buildLessonMaterialUserPrompt,
  LESSON_MATERIAL_SYSTEM_PROMPT,
  LessonMaterialPromptInput,
} from './lesson-material.prompt';
import {
  LessonMaterialOutput,
  parseAndValidateLessonMaterial,
} from './lesson-material.schema';
import { LLM_CLIENT_TOKEN, LlmClient } from './llm-client.interface';
import { runStructuredJsonLlm } from './structured-llm.runner';

const MATERIAL_TIMEOUT_MS = 45_000;

@Injectable()
export class LessonMaterialGeneratorService {
  private readonly logger = new Logger(LessonMaterialGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: LessonMaterialPromptInput): Promise<LessonMaterialOutput> {
    return runStructuredJsonLlm(this.llmClient, {
      name: 'generate-lesson-material',
      asType: 'chain',
      feature: 'lesson-material',
      traceInput: {
        scenarioTitle: input.scenarioTitle,
        lessonTitle: input.lessonTitle,
        selfAssessedLevel: input.selfAssessedLevel,
        previewExpressionCount: input.previewExpressions.length,
      },
      traceMetadata: {
        level: input.selfAssessedLevel,
      },
      systemPrompt: LESSON_MATERIAL_SYSTEM_PROMPT,
      userPrompt: buildLessonMaterialUserPrompt(input),
      timeoutMs: MATERIAL_TIMEOUT_MS,
      validate: parseAndValidateLessonMaterial,
      buildRepairPrompt: buildLessonMaterialRepairPrompt,
      retryExhaustedMessage: 'Lesson material output remained invalid after retry',
      logger: this.logger,
    });
  }
}
