import { Injectable, Logger, Optional } from '@nestjs/common';
import { LessonMaterialStatus, LessonProgressStatus } from '@prisma/client';
import { AiInvalidOutputError, AiTimeoutError } from '../../ai/ai-errors';
import { LessonMaterialGeneratorService } from '../../ai/lesson-material-generator.service';
import { runWithTraceContext } from '../../infra/observability/langfuse';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from '../review/mastery-derivation.service';
import {
  hydrateAndSaveLessonMaterial,
  HydratedExpression,
  HydratedLessonMaterialContent,
} from './lesson-material.persistence';

export { HydratedExpression, HydratedLessonMaterialContent };

@Injectable()
export class LessonMaterialExecutorService {
  private readonly logger = new Logger(LessonMaterialExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly generator: LessonMaterialGeneratorService,
    @Optional() private readonly masteryDerivation?: MasteryDerivationService,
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

    const startedAt = Date.now();
    this.logger.log(
      `Lesson material ${materialId} generation started: lessonId=${material.lessonId} userId=${material.userId}`,
    );

    try {
      const generated = await runWithTraceContext(
        {
          userId: material.userId,
          metadata: {
            materialId: material.id,
            lessonId: material.lessonId,
          },
        },
        () =>
          this.generator.generate({
            selfAssessedLevel:
              material.user.profile?.selfAssessedLevel ?? 'beginner',
            learningGoal: material.user.profile?.learningGoal ?? null,
            scenarioTitle: material.lesson.path.scenario.title,
            scenarioRawInput: material.lesson.path.scenario.rawInput,
            pathAssumptions,
            lessonTitle: material.lesson.title,
            lessonSummary: material.lesson.summary,
            previewExpressions,
            goalDescription:
              material.lesson.communicationTask?.goalDescription ?? null,
            successCriteria:
              material.lesson.communicationTask?.successCriteria ?? null,
          }),
      );

      await this.prisma.$transaction(async (tx) => {
        const hydrated = await hydrateAndSaveLessonMaterial(tx, {
          userId: material.userId,
          lessonId: material.lessonId,
          materialId: material.id,
          generated,
        });

        const progress = tx.lessonProgress?.findUnique
          ? await tx.lessonProgress.findUnique({
              where: {
                userId_lessonId: {
                  userId: material.userId,
                  lessonId: material.lessonId,
                },
              },
              select: { status: true, completedAt: true },
            })
          : null;

        if (
          progress?.status === LessonProgressStatus.completed &&
          progress.completedAt &&
          typeof tx.knowledgeItem?.findFirst === 'function'
        ) {
          const itemIds = new Set<string>([
            ...hydrated.groups.flatMap((g) =>
              g.expressions.map((e) => e.knowledgeItemId),
            ),
            ...hydrated.listeningIntents.map((i) => i.knowledgeItemId),
          ]);
          const derivation =
            this.masteryDerivation ?? new MasteryDerivationService(this.prisma);
          for (const itemId of itemIds) {
            await derivation.recomputeKnowledgeItem(tx, material.userId, itemId);
          }
        }
      });

      const exprCount = generated.groups.reduce(
        (sum, group) => sum + group.expressions.length,
        0,
      );
      this.logger.log(
        `Lesson material ${materialId} generation succeeded: expressions=${exprCount} turns=${generated.dialogue.turns.length} latencyMs=${Date.now() - startedAt}`,
      );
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
