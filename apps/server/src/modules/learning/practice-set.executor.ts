import { Injectable, Logger } from '@nestjs/common';
import {
  LessonMaterialStatus,
  PracticeItemType,
  PracticeSetStatus,
  Prisma,
} from '@prisma/client';
import { AiInvalidOutputError, AiTimeoutError } from '../../ai/ai-errors';
import { PracticeSetGeneratorService } from '../../ai/practice-set-generator.service';
import { PrismaService } from '../../infra/prisma/prisma.service';

@Injectable()
export class PracticeSetExecutorService {
  private readonly logger = new Logger(PracticeSetExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly generator: PracticeSetGeneratorService,
  ) {}

  async execute(practiceSetId: string): Promise<void> {
    const practiceSet = await this.prisma.practiceSet.findUnique({
      where: { id: practiceSetId },
      include: {
        lesson: {
          include: {
            communicationTask: true,
            path: {
              include: {
                scenario: true,
              },
            },
            materials: {
              where: { status: LessonMaterialStatus.succeeded },
              orderBy: { version: 'desc' },
              take: 1,
              include: {
                knowledgeLinks: {
                  orderBy: { sortOrder: 'asc' },
                  include: {
                    knowledgeItem: true,
                  },
                },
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

    if (!practiceSet || practiceSet.status !== PracticeSetStatus.pending) {
      return;
    }

    const latestMaterial = practiceSet.lesson.materials[0];
    const candidates =
      latestMaterial?.knowledgeLinks.map((link) => ({
        knowledgeItemId: link.knowledgeItemId,
        role: link.role,
        english: link.knowledgeItem.expression,
        meaningZh: link.knowledgeItem.meaningZh,
      })) ?? [];

    if (candidates.length === 0) {
      await this.prisma.practiceSet.update({
        where: { id: practiceSet.id },
        data: {
          status: PracticeSetStatus.failed,
          failureCode: 'MATERIAL_NOT_READY',
          failureMessage: '本课尚未完成教材生成，无法出题',
        },
      });
      return;
    }

    try {
      const generated = await this.generator.generate({
        selfAssessedLevel: practiceSet.user.profile?.selfAssessedLevel ?? 'beginner',
        scenarioTitle: practiceSet.lesson.path.scenario.title,
        lessonTitle: practiceSet.lesson.title,
        lessonSummary: practiceSet.lesson.summary,
        goalDescription: practiceSet.lesson.communicationTask?.goalDescription ?? null,
        successCriteria: practiceSet.lesson.communicationTask?.successCriteria ?? null,
        expressions: candidates,
      });

      await this.prisma.$transaction(async (tx) => {
        for (const item of generated.items) {
          await tx.practiceItem.create({
            data: {
              practiceSetId: practiceSet.id,
              knowledgeItemId: item.targetKnowledgeItemId,
              itemType: item.itemType as PracticeItemType,
              sortOrder: item.sortOrder,
              promptZh: item.promptZh,
              partnerLineEn: item.partnerLineEn,
              hintKeywordsJson: item.hintKeywords as Prisma.InputJsonValue,
              hintPattern: item.hintPattern,
              referenceAnswerEn: item.referenceAnswerEn,
            },
          });
        }

        await tx.practiceSet.update({
          where: { id: practiceSet.id },
          data: {
            status: PracticeSetStatus.succeeded,
            failureCode: null,
            failureMessage: null,
          },
        });
      });
    } catch (error) {
      const { code, message } = this.classifyFailure(error);
      this.logger.warn(
        `Practice set ${practiceSetId} generation failed [${code}]: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      await this.prisma.practiceSet.update({
        where: { id: practiceSet.id },
        data: {
          status: PracticeSetStatus.failed,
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
        message: '练习出题超时，请稍后重试',
      };
    }

    if (error instanceof AiInvalidOutputError) {
      return {
        code: 'AI_INVALID_OUTPUT',
        message: '本次出题结果不符合规范，请点击重试',
      };
    }

    return {
      code: 'AI_PROVIDER_ERROR',
      message: 'AI 服务暂时不可用，请稍后重试',
    };
  }
}
