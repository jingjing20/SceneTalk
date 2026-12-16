import { Injectable, Logger } from '@nestjs/common';
import { LearningPathStatus, Prisma } from '@prisma/client';
import {
  AiInvalidOutputError,
  AiTimeoutError,
} from '../../ai/ai-errors';
import { ScenarioPlanGeneratorService } from '../../ai/scenario-plan-generator.service';
import { runWithTraceContext } from '../../infra/observability/langfuse';
import { PrismaService } from '../../infra/prisma/prisma.service';

@Injectable()
export class ScenarioPlanExecutorService {
  private readonly logger = new Logger(ScenarioPlanExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly generator: ScenarioPlanGeneratorService,
  ) {}

  async execute(pathId: string): Promise<void> {
    const pathRecord = await this.prisma.learningPath.findUnique({
      where: { id: pathId },
      include: {
        scenario: true,
        user: {
          include: { profile: true },
        },
      },
    });

    if (!pathRecord || pathRecord.status !== LearningPathStatus.pending) {
      return;
    }

    const startedAt = Date.now();
    this.logger.log(
      `Path ${pathId} generation started: scenarioId=${pathRecord.scenarioId} userId=${pathRecord.userId}`,
    );

    try {
      const plan = await runWithTraceContext(
        {
          userId: pathRecord.userId,
          metadata: {
            pathId: pathRecord.id,
            scenarioId: pathRecord.scenarioId,
          },
        },
        () =>
          this.generator.generate({
            rawInput: pathRecord.scenario.rawInput,
            selfAssessedLevel:
              pathRecord.user.profile?.selfAssessedLevel ?? 'beginner',
            learningGoal: pathRecord.user.profile?.learningGoal ?? null,
            userFeedback: pathRecord.userFeedback ?? null,
          }),
      );

      await this.prisma.$transaction(async (tx) => {
        await tx.scenario.update({
          where: { id: pathRecord.scenarioId },
          data: { title: plan.scenarioTitle },
        });

        const moduleIdMap = new Map<string, string>();
        for (const mod of plan.modules) {
          const createdMod = await tx.learningModule.create({
            data: {
              pathId: pathRecord.id,
              title: mod.title,
              sortOrder: mod.sortOrder,
            },
          });
          moduleIdMap.set(mod.tempKey, createdMod.id);
        }

        for (const lesson of plan.lessons) {
          const moduleId =
            lesson.moduleTempKey !== null
              ? (moduleIdMap.get(lesson.moduleTempKey) ?? null)
              : null;

          await tx.lesson.create({
            data: {
              pathId: pathRecord.id,
              moduleId,
              title: lesson.title,
              summary: lesson.summary,
              previewExpressionsJson: lesson.previewExpressions as Prisma.InputJsonValue,
              sortOrder: lesson.sortOrder,
              communicationTask: {
                create: {
                  goalDescription: lesson.communicationTask.goalDescription,
                  successCriteria: lesson.communicationTask.successCriteria,
                },
              },
            },
          });
        }

        await tx.learningPath.update({
          where: { id: pathRecord.id },
          data: {
            status: LearningPathStatus.succeeded,
            assumptionsJson: plan.assumptions as Prisma.InputJsonValue,
            failureCode: null,
            failureMessage: null,
          },
        });
      });

      this.logger.log(
        `Path ${pathId} generation succeeded: lessons=${plan.lessons.length} latencyMs=${Date.now() - startedAt}`,
      );
    } catch (error) {
      const { code, message } = this.classifyFailure(error);
      this.logger.warn(`Path ${pathId} generation failed [${code}]: ${error instanceof Error ? error.message : String(error)}`);

      await this.prisma.learningPath.update({
        where: { id: pathRecord.id },
        data: {
          status: LearningPathStatus.failed,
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
        message: '生成超时，请稍后重试',
      };
    }

    if (error instanceof AiInvalidOutputError) {
      return {
        code: 'AI_INVALID_OUTPUT',
        message: '本次生成结果不符合课程规范，请重试或补充场景描述',
      };
    }

    return {
      code: 'AI_PROVIDER_ERROR',
      message: 'AI 服务暂时不可用，请稍后重试',
    };
  }
}
