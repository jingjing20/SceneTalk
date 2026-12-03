import { Injectable, Logger } from '@nestjs/common';
import {
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  LessonExpressionRole,
  LessonMaterialStatus,
  Prisma,
} from '@prisma/client';
import { AiInvalidOutputError, AiTimeoutError } from '../../ai/ai-errors';
import { LessonMaterialGeneratorService } from '../../ai/lesson-material-generator.service';
import { normalizeExpressionText } from '../../ai/lesson-material.schema';
import { PrismaService } from '../../infra/prisma/prisma.service';

export interface HydratedExpression {
  knowledgeItemId: string;
  role: LessonExpressionRole;
  usageSlot: KnowledgeUsageSlot;
  english: string;
  meaningZh: string;
  usageNote: string;
  exampleEn: string;
  exampleZh: string;
}

export interface HydratedLessonMaterialContent {
  lessonOverview: string;
  groups: Array<{
    title: string;
    sortOrder: number;
    expressions: HydratedExpression[];
  }>;
  dialogue: {
    setting: string;
    turns: Array<{
      speaker: string;
      isLearner: boolean;
      english: string;
      chinese: string;
    }>;
  };
}

@Injectable()
export class LessonMaterialExecutorService {
  private readonly logger = new Logger(LessonMaterialExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly generator: LessonMaterialGeneratorService,
  ) {}

  async execute(materialId: string): Promise<void> {
    const material = await this.prisma.lessonMaterial.findUnique({
      where: { id: materialId },
      include: {
        lesson: {
          include: {
            communicationTask: true,
            path: {
              include: {
                scenario: true,
              },
            },
          },
        },
        user: {
          include: {
            profile: true,
          },
        },
      },
    });

    if (!material || material.status !== LessonMaterialStatus.pending) {
      return;
    }

    const pathAssumptions = Array.isArray(material.lesson.path.assumptionsJson)
      ? material.lesson.path.assumptionsJson.filter(
          (item): item is string => typeof item === 'string',
        )
      : [];

    const previewExpressions = Array.isArray(material.lesson.previewExpressionsJson)
      ? material.lesson.previewExpressionsJson.filter(
          (item): item is string => typeof item === 'string',
        )
      : [];

    try {
      const generated = await this.generator.generate({
        selfAssessedLevel: material.user.profile?.selfAssessedLevel ?? 'beginner',
        learningGoal: material.user.profile?.learningGoal ?? null,
        scenarioTitle: material.lesson.path.scenario.title,
        scenarioRawInput: material.lesson.path.scenario.rawInput,
        pathAssumptions,
        lessonTitle: material.lesson.title,
        lessonSummary: material.lesson.summary,
        previewExpressions,
        goalDescription: material.lesson.communicationTask?.goalDescription ?? null,
        successCriteria: material.lesson.communicationTask?.successCriteria ?? null,
      });

      await this.prisma.$transaction(async (tx) => {
        const hydratedGroups: HydratedLessonMaterialContent['groups'] = [];
        let globalSortOrder = 0;

        for (const group of generated.groups) {
          const hydratedExpressions: HydratedExpression[] = [];

          for (const expr of group.expressions) {
            globalSortOrder += 1;
            const normalizedText = normalizeExpressionText(expr.english);
            const usageSlot = expr.usageSlot as KnowledgeUsageSlot;
            const role = expr.role as LessonExpressionRole;

            const knowledgeItem = await tx.knowledgeItem.upsert({
              where: {
                userId_normalizedText_usageSlot: {
                  userId: material.userId,
                  normalizedText,
                  usageSlot,
                },
              },
              create: {
                userId: material.userId,
                expression: expr.english,
                normalizedText,
                usageSlot,
                meaningZh: expr.meaningZh,
                usageNote: expr.usageNote,
                exampleEn: expr.exampleEn,
                exampleZh: expr.exampleZh,
                masteryState: KnowledgeMasteryState.unseen,
              },
              update: {
                meaningZh: expr.meaningZh,
                usageNote: expr.usageNote,
                exampleEn: expr.exampleEn,
                exampleZh: expr.exampleZh,
              },
            });

            await tx.lessonKnowledgeItem.create({
              data: {
                lessonId: material.lessonId,
                materialId: material.id,
                knowledgeItemId: knowledgeItem.id,
                groupTitle: group.title,
                role,
                sortOrder: globalSortOrder,
              },
            });

            hydratedExpressions.push({
              knowledgeItemId: knowledgeItem.id,
              role,
              usageSlot,
              english: expr.english,
              meaningZh: expr.meaningZh,
              usageNote: expr.usageNote,
              exampleEn: expr.exampleEn,
              exampleZh: expr.exampleZh,
            });
          }

          hydratedGroups.push({
            title: group.title,
            sortOrder: group.sortOrder,
            expressions: hydratedExpressions,
          });
        }

        const hydratedContent: HydratedLessonMaterialContent = {
          lessonOverview: generated.lessonOverview,
          groups: hydratedGroups,
          dialogue: generated.dialogue,
        };

        await tx.lessonMaterial.update({
          where: { id: material.id },
          data: {
            status: LessonMaterialStatus.succeeded,
            contentJson: hydratedContent as unknown as Prisma.InputJsonValue,
            failureCode: null,
            failureMessage: null,
          },
        });
      });
    } catch (error) {
      const { code, message } = this.classifyFailure(error);
      this.logger.warn(
        `Lesson material ${materialId} generation failed [${code}]: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      await this.prisma.lessonMaterial.update({
        where: { id: material.id },
        data: {
          status: LessonMaterialStatus.failed,
          failureCode: code,
          failureMessage: message,
        },
      });
    }
  }

  private classifyFailure(error: unknown): { code: string; message: string } {
    if (error instanceof AiTimeoutError) {
      return {
        code: 'AI_TIMEOUT',
        message: '教材生成超时，请稍后重试',
      };
    }

    if (error instanceof AiInvalidOutputError) {
      return {
        code: 'AI_INVALID_OUTPUT',
        message: '本次教材生成不符合教学结构规范，请点击重试',
      };
    }

    return {
      code: 'AI_PROVIDER_ERROR',
      message: 'AI 服务暂时不可用，请稍后重试',
    };
  }
}
