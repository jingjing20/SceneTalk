import { parseAndValidateScenarioPlan } from './scenario-plan.schema';

const VALID_SIMPLE_PLAN = {
  scenarioTitle: '海外餐厅点餐',
  complexity: 'simple',
  assumptions: ['默认场景为普通西餐厅就餐', '默认学习者为初级水平'],
  modules: [],
  lessons: [
    {
      moduleTempKey: null,
      title: '入座与询问菜单',
      summary: '说明人数并礼貌索要菜单或稍作考虑',
      sortOrder: 1,
      communicationTask: {
        goalDescription: '向服务员说明人数并要到菜单',
        successCriteria: '能自然说出人数并请求再看一会儿菜单',
      },
      previewExpressions: [
        'A table for two, please.',
        'Could we have a few more minutes to look at the menu?',
      ],
    },
    {
      moduleTempKey: null,
      title: '点餐与饮品沟通',
      summary: '点主菜、饮品并说明忌口',
      sortOrder: 2,
      communicationTask: {
        goalDescription: '完成一道主菜和饮品的点单',
        successCriteria: '准确表达餐品和饮品偏好',
      },
      previewExpressions: [
        'Just tap water, please.',
        'I will have the grilled salmon.',
      ],
    },
  ],
};

describe('parseAndValidateScenarioPlan', () => {
  it('accepts valid simple plan wrapped in markdown json fence', () => {
    const raw = `\`\`\`json\n${JSON.stringify(VALID_SIMPLE_PLAN)}\n\`\`\``;
    const result = parseAndValidateScenarioPlan(raw);
    expect(result.ok).toBe(true);
    expect(result.data?.complexity).toBe('simple');
    expect(result.data?.lessons).toHaveLength(2);
  });

  it('rejects simple plan with non-empty modules or non-null moduleTempKey', () => {
    const invalid = {
      ...VALID_SIMPLE_PLAN,
      modules: [{ tempKey: 'm1', title: '基础', sortOrder: 1 }],
    };
    const result = parseAndValidateScenarioPlan(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('Simple scenarios must have an empty modules array');
  });

  it('rejects complex plan with fewer than 2 modules or unmatched moduleTempKey', () => {
    const invalid = {
      ...VALID_SIMPLE_PLAN,
      complexity: 'complex',
      modules: [
        { tempKey: 'm1', title: '项目介绍', sortOrder: 1 },
        { tempKey: 'm2', title: '技术追问', sortOrder: 2 },
      ],
      lessons: VALID_SIMPLE_PLAN.lessons.map((l, idx) => ({
        ...l,
        moduleTempKey: idx === 0 ? 'm1' : 'missing_key',
      })),
    };
    const result = parseAndValidateScenarioPlan(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('valid module tempKey');
  });

  it('rejects previewExpressions without English text', () => {
    const invalid = {
      ...VALID_SIMPLE_PLAN,
      lessons: VALID_SIMPLE_PLAN.lessons.map((l) => ({
        ...l,
        previewExpressions: ['中文表达一', '中文表达二'],
      })),
    };
    const result = parseAndValidateScenarioPlan(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('English');
  });
});
