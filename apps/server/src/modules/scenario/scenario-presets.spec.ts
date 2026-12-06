import { lessonMaterialOutputSchema } from '../../ai/lesson-material.schema';
import { scenarioPlanOutputSchema } from '../../ai/scenario-plan.schema';
import { SCENARIO_PRESET_BUNDLES } from './scenario-presets';

describe('SCENARIO_PRESET_BUNDLES schema integrity [auto]', () => {
  it('contains 3 built-in preset bundles with valid plans and rich lesson materials', () => {
    expect(SCENARIO_PRESET_BUNDLES).toHaveLength(3);

    for (const bundle of SCENARIO_PRESET_BUNDLES) {
      const planValidation = scenarioPlanOutputSchema.safeParse({
        scenarioTitle: bundle.scenarioTitle,
        complexity: 'simple',
        assumptions: bundle.assumptions,
        modules: [],
        lessons: bundle.lessons.map((lesson) => ({
          moduleTempKey: null,
          title: lesson.title,
          summary: lesson.summary,
          sortOrder: lesson.sortOrder,
          communicationTask: lesson.communicationTask,
          previewExpressions: lesson.previewExpressions,
        })),
      });

      expect({
        presetCode: bundle.presetCode,
        ok: planValidation.success,
        issues: planValidation.success ? [] : planValidation.error.issues,
      }).toEqual({
        presetCode: bundle.presetCode,
        ok: true,
        issues: [],
      });

      for (const lesson of bundle.lessons) {
        const materialValidation = lessonMaterialOutputSchema.safeParse(
          lesson.material,
        );
        expect({
          presetCode: bundle.presetCode,
          lessonTitle: lesson.title,
          ok: materialValidation.success,
          issues: materialValidation.success
            ? []
            : materialValidation.error.issues,
        }).toEqual({
          presetCode: bundle.presetCode,
          lessonTitle: lesson.title,
          ok: true,
          issues: [],
        });
      }
    }
  });
});
