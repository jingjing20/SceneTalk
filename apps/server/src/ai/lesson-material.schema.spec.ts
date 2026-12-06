import {
  normalizeExpressionText,
  parseAndValidateLessonMaterial,
} from './lesson-material.schema';

const VALID_MATERIAL = {
  lessonOverview: '本课聚焦海外餐厅进店入座、询问等位、点水与争取看菜单时间的完整高频表达。',
  groups: [
    {
      title: '进店入座与等位确认',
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
          english: 'Do you have a reservation?',
          meaningZh: '请问您有预约吗？',
          usageNote: '热门餐厅进门常问，没预约可直接回答 No, we do not.',
          exampleEn: 'Good evening! Do you have a reservation with us?',
          exampleZh: '晚上好！请问您有在我们这儿预约吗？',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'How long is the wait?',
          meaningZh: '大概需要等多久？',
          usageNote: '需要排队等位时最地道的问法，简洁自然。',
          exampleEn: 'No reservation—how long is the wait right now?',
          exampleZh: '没预约——现在大概需要等多久？',
        },
      ],
    },
    {
      title: '带位落座与选位偏好',
      sortOrder: 2,
      expressions: [
        {
          role: 'listening',
          usageSlot: 'sentence',
          english: 'Right this way, please.',
          meaningZh: '请这边走。',
          usageNote: '服务员带位时的惯用语，直接跟上即可。',
          exampleEn: 'We have a booth ready. Right this way, please.',
          exampleZh: '我们有卡座准备好了，请这边走。',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'Could we sit by the window if possible?',
          meaningZh: '如果方便的话我们可以坐窗边吗？',
          usageNote: '句尾加 if possible 显得很客气，不强人所难。',
          exampleEn: 'Could we sit by the window if possible? That would be great.',
          exampleZh: '方便的话我们可以坐窗边吗？那就太好了。',
        },
        {
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'Could we see the menu, please?',
          meaningZh: '可以给我们看一下菜单吗？',
          usageNote: '入座后如果桌上没放菜单可直接这样礼貌询问。',
          exampleEn: 'Excuse me, could we see the menu, please?',
          exampleZh: '不好意思，可以给我们看看菜单吗？',
        },
      ],
    },
    {
      title: '饮品与争取看菜单时间',
      sortOrder: 3,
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
    setting: '周五晚上，你和朋友没预约走进一家热闹的西餐厅，沟通等位、选座、点水并再看一会儿菜单。',
    turns: [
      {
        speaker: 'Host',
        isLearner: false,
        english: 'Good evening! Do you have a reservation?',
        chinese: '晚上好！请问您有预约吗？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'No, we do not. A table for two, please. How long is the wait?',
        chinese: '没有预约。请给我一张两人桌，大概需要等多久？',
      },
      {
        speaker: 'Host',
        isLearner: false,
        english: 'How many in your party? Just two? Actually we have a table opening up right now.',
        chinese: '请问一共几位？就两位吗？正好现在有张桌子空出来了。',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'That is great! Could we sit by the window if possible?',
        chinese: '太好了！如果方便的话我们可以坐窗边吗？',
      },
      {
        speaker: 'Host',
        isLearner: false,
        english: 'Sure thing! Right this way, please.',
        chinese: '没问题！请这边走。',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Thank you so much. Could we see the menu, please?',
        chinese: '非常感谢。可以给我们看一下菜单吗？',
      },
      {
        speaker: 'Waiter',
        isLearner: false,
        english: 'Hi there, here are your menus! Can I start you off with something to drink?',
        chinese: '你好，这是你们的菜单！先来点喝的吗？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Just tap water, please, for both of us.',
        chinese: '我们俩都要普通饮用水就好，谢谢。',
      },
      {
        speaker: 'Waiter',
        isLearner: false,
        english: 'Got it. Are you ready to order food, or do you need a bit longer?',
        chinese: '好的。需要现在点菜吗，还是再看一会儿？',
      },
      {
        speaker: 'You',
        isLearner: true,
        english: 'Could we have a few more minutes to look at the menu? Thanks!',
        chinese: '我们可以再看几分钟菜单吗？谢谢！',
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

  it('accepts valid 10-expression 10-turn material wrapped in json fence', () => {
    const raw = `\`\`\`json\n${JSON.stringify(VALID_MATERIAL)}\n\`\`\``;
    const result = parseAndValidateLessonMaterial(raw);
    expect(result.ok).toBe(true);
    expect(result.data?.groups).toHaveLength(3);
    expect(result.data?.dialogue.turns).toHaveLength(10);
  });

  it('rejects material with fewer than 10 expressions', () => {
    const invalid = {
      ...VALID_MATERIAL,
      groups: [VALID_MATERIAL.groups[0]!, VALID_MATERIAL.groups[1]!],
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('10-14');
  });

  it('rejects material with fewer than 3 listening expressions', () => {
    const invalid = {
      ...VALID_MATERIAL,
      groups: VALID_MATERIAL.groups.map((g) => ({
        ...g,
        expressions: g.expressions.map((e) => ({ ...e, role: 'speaking' })),
      })),
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('at least 3 listening');
  });

  it('rejects material with fewer than 10 dialogue turns', () => {
    const invalid = {
      ...VALID_MATERIAL,
      dialogue: {
        ...VALID_MATERIAL.dialogue,
        turns: VALID_MATERIAL.dialogue.turns.slice(0, 6),
      },
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('dialogue.turns');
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
        VALID_MATERIAL.groups[0]!.expressions[3]!,
      ],
    };
    const invalid = {
      ...VALID_MATERIAL,
      groups: [dupGroup, VALID_MATERIAL.groups[1]!, VALID_MATERIAL.groups[2]!],
    };
    const result = parseAndValidateLessonMaterial(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('Duplicate normalized expression');
  });
});
