import { Inject, Injectable, Logger } from '@nestjs/common';
import { AiInvalidOutputError } from './ai-errors';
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

const MATERIAL_TIMEOUT_MS = 30_000;

@Injectable()
export class LessonMaterialGeneratorService {
  private readonly logger = new Logger(LessonMaterialGeneratorService.name);

  constructor(
    @Inject(LLM_CLIENT_TOKEN) private readonly llmClient: LlmClient,
  ) {}

  async generate(input: LessonMaterialPromptInput): Promise<LessonMaterialOutput> {
    const userPrompt = buildLessonMaterialUserPrompt(input);
    const firstResponse = await this.llmClient.completeJson({
      systemPrompt: LESSON_MATERIAL_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: MATERIAL_TIMEOUT_MS,
    });

    const firstValidation = parseAndValidateLessonMaterial(firstResponse.content);
    if (firstValidation.ok && firstValidation.data) {
      return firstValidation.data;
    }

    this.logger.warn(
      `Lesson material first attempt invalid (${firstValidation.errorSummary}), retrying once`,
    );

    const repairPrompt = buildLessonMaterialRepairPrompt(
      userPrompt,
      firstResponse.content,
      firstValidation.errorSummary ?? 'Schema validation failed',
    );
    const secondResponse = await this.llmClient.completeJson({
      systemPrompt: LESSON_MATERIAL_SYSTEM_PROMPT,
      userPrompt: repairPrompt,
      timeoutMs: MATERIAL_TIMEOUT_MS,
    });

    const secondValidation = parseAndValidateLessonMaterial(secondResponse.content);
    if (secondValidation.ok && secondValidation.data) {
      return secondValidation.data;
    }

    throw new AiInvalidOutputError(
      secondValidation.errorSummary ?? 'Lesson material output remained invalid after retry',
    );
  }
}
