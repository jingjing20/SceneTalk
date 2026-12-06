import { ATTRACTION_AND_TRANSIT_PRESET } from './presets/attraction-and-transit.preset';
import { HOTEL_CHECKIN_PRESET } from './presets/hotel-checkin.preset';
import { RESTAURANT_ORDERING_PRESET } from './presets/restaurant-ordering.preset';
import { ScenarioPresetBundle } from './presets/types';

export { PresetLessonBundle, ScenarioPresetBundle } from './presets/types';

export interface ScenarioPreset {
  presetCode: string;
  title: string;
  defaultInput: string;
  category: string;
  hasPrebuiltBundle: boolean;
  prebuiltLessonCount: number;
}

export const SCENARIO_PRESET_BUNDLES: readonly ScenarioPresetBundle[] = [
  RESTAURANT_ORDERING_PRESET,
  HOTEL_CHECKIN_PRESET,
  ATTRACTION_AND_TRANSIT_PRESET,
];

export const SCENARIO_PRESETS: readonly ScenarioPreset[] =
  SCENARIO_PRESET_BUNDLES.map((bundle) => ({
    presetCode: bundle.presetCode,
    title: bundle.title,
    defaultInput: bundle.defaultInput,
    category: bundle.category,
    hasPrebuiltBundle: true,
    prebuiltLessonCount: bundle.lessons.length,
  }));

export function findPresetByCode(
  presetCode?: string | null,
): ScenarioPreset | undefined {
  if (!presetCode) {
    return undefined;
  }
  return SCENARIO_PRESETS.find((preset) => preset.presetCode === presetCode);
}

export function findPresetBundleByCode(
  presetCode?: string | null,
): ScenarioPresetBundle | undefined {
  if (!presetCode) {
    return undefined;
  }
  return SCENARIO_PRESET_BUNDLES.find(
    (bundle) => bundle.presetCode === presetCode,
  );
}

export function isDefaultPresetInput(
  bundle: ScenarioPresetBundle,
  rawInput: string,
): boolean {
  return rawInput.trim() === bundle.defaultInput.trim();
}
