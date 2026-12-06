import {
  KnowledgeMasteryState,
  KnowledgeUsageSlot,
  LessonExpressionRole,
  LessonMaterialStatus,
  Prisma,
} from '@prisma/client';
import {
  LessonMaterialOutput,
  normalizeExpressionText,
} from '../../ai/lesson-material.schema';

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

export interface MaterialPersistenceTx {
  knowledgeItem: Pick<Prisma.TransactionClient['knowledgeItem'], 'upsert'>;
  lessonKnowledgeItem: Pick<Prisma.TransactionClient['lessonKnowledgeItem'], 'create'>;
  lessonMaterial: Pick<Prisma.TransactionClient['lessonMaterial'], 'update'>;
}

export async function hydrateAndSaveLessonMaterial(
  tx: MaterialPersistenceTx,
  params: {
    userId: string;
    lessonId: string;
    materialId: string;
    generated: LessonMaterialOutput;
  },
): Promise<HydratedLessonMaterialContent> {
  const { userId, lessonId, materialId, generated } = params;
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
            userId,
            normalizedText,
            usageSlot,
          },
        },
        create: {
          userId,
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
          lessonId,
          materialId,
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
    where: { id: materialId },
    data: {
      status: LessonMaterialStatus.succeeded,
      contentJson: hydratedContent as unknown as Prisma.InputJsonValue,
      failureCode: null,
      failureMessage: null,
    },
  });

  return hydratedContent;
}
