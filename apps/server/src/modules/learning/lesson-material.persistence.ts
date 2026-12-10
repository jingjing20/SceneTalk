import {
  KnowledgeKind,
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
import {
  buildStoredListeningJson,
  PublicListeningIntentDto,
} from './listening.types';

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
  listeningIntents: PublicListeningIntentDto[];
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
  lessonKnowledgeItem: Pick<
    Prisma.TransactionClient['lessonKnowledgeItem'],
    'create'
  >;
  lessonMaterial: Pick<Prisma.TransactionClient['lessonMaterial'], 'update'>;
}

const LISTENING_GROUP_TITLE = '听懂对方';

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
          userId_kind_normalizedText_usageSlot: {
            userId,
            kind: KnowledgeKind.expression,
            normalizedText,
            usageSlot,
          },
        },
        create: {
          userId,
          kind: KnowledgeKind.expression,
          expression: expr.english,
          normalizedText,
          usageSlot,
          meaningZh: expr.meaningZh,
          usageNote: expr.usageNote,
          exampleEn: expr.exampleEn,
          exampleZh: expr.exampleZh,
          listeningJson: Prisma.DbNull,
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

  const hydratedListeningIntents: PublicListeningIntentDto[] = [];

  for (const intent of generated.listeningIntents) {
    globalSortOrder += 1;
    const storedListening = buildStoredListeningJson({
      meaningZh: intent.meaningZh,
      variants: intent.variants,
      distractorsZh: intent.distractorsZh,
      suggestedResponses: intent.suggestedResponses,
    });
    const standardVariant = storedListening.variants[0]!;
    const normalizedText = normalizeExpressionText(standardVariant.text);
    const firstResponse = storedListening.suggestedResponses[0]!;

    const knowledgeItem = await tx.knowledgeItem.upsert({
      where: {
        userId_kind_normalizedText_usageSlot: {
          userId,
          kind: KnowledgeKind.listening_intent,
          normalizedText,
          usageSlot: KnowledgeUsageSlot.sentence,
        },
      },
      create: {
        userId,
        kind: KnowledgeKind.listening_intent,
        expression: standardVariant.text,
        normalizedText,
        usageSlot: KnowledgeUsageSlot.sentence,
        meaningZh: intent.meaningZh,
        usageNote: intent.usageNote,
        exampleEn: firstResponse.en,
        exampleZh: firstResponse.zh,
        listeningJson: storedListening as unknown as Prisma.InputJsonValue,
        masteryState: KnowledgeMasteryState.unseen,
      },
      update: {
        meaningZh: intent.meaningZh,
        usageNote: intent.usageNote,
        exampleEn: firstResponse.en,
        exampleZh: firstResponse.zh,
        listeningJson: storedListening as unknown as Prisma.InputJsonValue,
      },
    });

    await tx.lessonKnowledgeItem.create({
      data: {
        lessonId,
        materialId,
        knowledgeItemId: knowledgeItem.id,
        groupTitle: LISTENING_GROUP_TITLE,
        role: LessonExpressionRole.listening,
        sortOrder: globalSortOrder,
      },
    });

    hydratedListeningIntents.push({
      knowledgeItemId: knowledgeItem.id,
      meaningZh: intent.meaningZh,
      usageNote: intent.usageNote,
      variants: storedListening.variants,
      options: storedListening.options,
      suggestedResponses: storedListening.suggestedResponses,
    });
  }

  const hydratedContent: HydratedLessonMaterialContent = {
    lessonOverview: generated.lessonOverview,
    groups: hydratedGroups,
    listeningIntents: hydratedListeningIntents,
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
