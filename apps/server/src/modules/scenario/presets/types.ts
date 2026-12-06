import { LessonMaterialOutput } from '../../../ai/lesson-material.schema';

export interface PresetLessonBundle {
  title: string;
  summary: string;
  sortOrder: number;
  previewExpressions: string[];
  communicationTask: {
    goalDescription: string;
    successCriteria: string;
  };
  material: LessonMaterialOutput;
}

export interface ScenarioPresetBundle {
  presetCode: string;
  title: string;
  defaultInput: string;
  category: string;
  scenarioTitle: string;
  assumptions: string[];
  lessons: PresetLessonBundle[];
}
