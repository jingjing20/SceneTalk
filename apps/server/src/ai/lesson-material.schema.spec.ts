import {
  normalizeExpressionText,
  parseAndValidateLessonMaterial,
} from './lesson-material.schema';

const VALID_MATERIAL = {
  lessonOverview: '本课聚焦海外餐厅进店入座、要菜单与点水的核心高频表达。',
  groups: [
    {
      title: '入座与人数说明',
      sortOrder: 1,
      expressions: [
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'How many in your party?',
          meaningZh: '请问几位用餐？',
          usageNote: '餐厅迎宾最常问的一句话，party 这里指同行人数，不是派对。',
          exampleEn: 'Welcome in! How many in your party?',
          exampleZh: '欢迎光临！请问几位？',
        },
        {
          role: 'speaking',
          usageSlot: 'phrase',
          english: 'A table for two, please.',
          meaningZh: '请给我一张两人桌。',
          usageNote: '直接礼貌，人数直接替换 two 即可。',
          exampleEn: 'Hi, a table for two, please.',
          exampleZh: '你好，请给我一张两人桌。',
        },
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'Right this way, please.',
          meaningZh: '请这边走。',
          usageNote: '服务员带位时的惯用语，直接跟上即可。',
          exampleEn: 'We have a booth ready. Right this way, please.',
          exampleZh: '我们有卡座准备好了，请这边走。',
        },
      ],
    },
    {
      title: '饮品与争取看菜单时间',
      sortOrder: 2,
      expressions: [
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'Can I start you off with something to drink?',
          meaningZh: '先来点喝的吗？',
          usageNote: '欧美餐厅点主菜前几乎必问。',
          exampleEn: 'Can I start you off with something to drink while you look?',
          exampleZh: '你们看菜单的时候先来点喝的吗？',
        },
        {
          role: 'speaking',
          usageSlot: 'phrase',
          english: 'Just tap water, please.',
          meaningZh: '只要普通饮用水就好。',
          usageNote: 'tap water 是免费直饮水，区别于收费瓶装水 still/sparkling。',
          exampleEn: 'Just tap water for both of us, please.',
          exampleZh: '我们俩都要普通饮用水就好。',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'Could we have a few more minutes to look at the menu?',
          meaningZh: '我们可以再看几分钟菜单吗？',
          usageNote: '注意用 look at the menu，不要中式直译成 watch menu。',
          exampleEn: 'Sorry, could we have a few more minutes to look at the menu?',
          exampleZh: '不好意思，我们可以再看几分钟菜单吗？',
        },
      ],
    },
  ],
  dialogue: {
    setting: '周五晚上，你和朋友走进一家西餐厅并准备先点水再看菜单。',
    turns: [
      {
        speaker: 'Host',
        isLearner: false,
        english: 'Good evening! How many in your party?',
        chinese: '晚上好！请问几位？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Hi, a table for two, please.',
        chinese: '你好，两人桌，谢谢。',
      },
      {
        speaker: 'Host',
        isLearner: false,
        english: 'Right this way, please. Here are your menus.',
        chinese: '请这边走，这是你们的菜单。',
      },
      {
        speaker: 'Waiter',
        isLearner: false,
        english: 'Hi there! Can I start you off with something to drink?',
        chinese: '你好！先来点喝的吗？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Just tap water, please. Could we have a few more minutes to look at the menu?',
        chinese: '只要普通水就好。我们能再看几分钟菜单吗？',
      },
      {
        speaker: 'Waiter',
        isLearner: false,
        english: 'Of course! Take your time, I will be right back with your water.',
        chinese: '当然！慢慢看，我马上把水拿过来。',
      },
    ],
  },
};

describe('parseAndValidateLessonMaterial', () => {
  it('normalizes expression text consistently', () => {
    expect(normalizeExpressionText('  A   Table  For TWO, please. ')).toBe(
      'a table for two, please.',
    );
  });

  it('accepts valid 6-expression 6-turn material wrapped in json fence', () => {
    const raw = `\`\`\`json\n${JSON.stringify(VALID_MATERIAL)}\n\`\`\``;
    const result = parseAndValidateLessonMaterial(raw);
    expect(result.ok).toBe(true);
    expect(result.data?.groups).toHaveLength(2);
    expect(result.data?.dialogue.turns).toHaveLength(6);
  });

  it('rejects material with fewer than 6 expressions', () => {
    const invalid = {
      ...VALID_MATERIAL,
      groups: [VALID_MATERIAL.groups[0]!],
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('6-8');
  });

  it('rejects material with fewer than 2 listening expressions', () => {
    const invalid = {
      ...VALID_MATERIAL,
      groups: VALID_MATERIAL.groups.map((g) => ({
        ...g,
        expressions: g.expressions.map((e) => ({ ...e, role: 'speaking' })),
      })),
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('at least 2 listening');
  });

  it('rejects duplicate normalized expression + usageSlot in same generation', () => {
    const dupGroup = {
      ...VALID_MATERIAL.groups[0]!,
      expressions: [
        VALID_MATERIAL.groups[0]!.expressions[0]!,
        {
          ...VALID_MATERIAL.groups[0]!.expressions[0]!,
          english: '  how many in your party? ',
        },
        VALID_MATERIAL.groups[0]!.expressions[2]!,
      ],
    };
    const invalid = {
      ...VALID_MATERIAL,
      groups: [dupGroup, VALID_MATERIAL.groups[1]!],
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('Duplicate normalized expression');
  });
});
