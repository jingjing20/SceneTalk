export interface ScenarioPreset {
  presetCode: string;
  title: string;
  defaultInput: string;
  category: string;
}

export const SCENARIO_PRESETS: readonly ScenarioPreset[] = [
  {
    presetCode: 'restaurant_ordering',
    title: '餐厅点餐',
    defaultInput: '海外餐厅就餐，包括入座、点餐、饮品、忌口说明与结账',
    category: '日常出行',
  },
  {
    presetCode: 'hotel_checkin',
    title: '酒店入住',
    defaultInput: '海外酒店办理入住、询问设施、处理房间问题与退房沟通',
    category: '日常出行',
  },
  {
    presetCode: 'attraction_and_transit_tickets',
    title: '景点与交通购票',
    defaultInput: '海外旅游购买景点门票、地铁或火车票以及问路换乘',
    category: '日常出行',
  },
];

export function findPresetByCode(presetCode?: string | null): ScenarioPreset | undefined {
  if (!presetCode) {
    return undefined;
  }
  return SCENARIO_PRESETS.find((preset) => preset.presetCode === presetCode);
}
