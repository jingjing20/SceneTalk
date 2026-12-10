import {
  computeContentWordOverlapRatio,
  normalizeExpressionText,
  parseAndValidateLessonMaterial,
} from './lesson-material.schema';

const VALID_MATERIAL = {
  lessonOverview:
    '本课聚焦海外餐厅进店入座、询问等位、听懂迎宾常见说法与争取看菜单时间的完整表达。',
  groups: [
    {
      title: '进店入座与等位确认',
      sortOrder: 1,
      expressions: [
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
          role: 'speaking',
          usageSlot: 'sentence',
          english: 'We do not have a reservation.',
          meaningZh: '我们没有预约。',
          usageNote: '进门被问及预约时最自然直接的回应。',
          exampleEn: 'Hi, we do not have a reservation tonight.',
          exampleZh: '你好，我们今晚没有预约。',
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
      title: '选座与菜单沟通',
      sortOrder: 2,
      expressions: [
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
          exampleEn:
            'Sorry, could we have a few more minutes to look at the menu?',
          exampleZh: '不好意思，我们可以再看几分钟菜单吗？',
        },
      ],
    },
  ],
  listeningIntents: [
    {
      meaningZh: '询问你们一共几位用餐',
      usageNote: '直接报出人数即可，例如 Just two of us.',
      variants: [
        { text: 'How many in your party?', style: 'standard' },
        { text: 'Just the two of you tonight?', style: 'casual' },
        { text: 'How many guests will be dining together?', style: 'paraphrase' },
      ],
      distractorsZh: ['询问你有没有提前预约', '询问你要坐室内还是室外', '询问是否现在就可以点菜'],
      suggestedResponses: [
        { en: 'Just two of us, please.', zh: '就我们两位，谢谢。' },
      ],
    },
    {
      meaningZh: '询问是否先点一些饮品',
      usageNote: '可以先要免费直饮水，或直接点饮料。',
      variants: [
        { text: 'Can I start you off with something to drink?', style: 'standard' },
        { text: 'Anything to sip on while you look?', style: 'casual' },
        { text: 'Would you care for any beverages first?', style: 'paraphrase' },
      ],
      distractorsZh: ['询问有没有食物过敏', '询问要不要加点开胃菜', '询问是否需要现在结账'],
      suggestedResponses: [
        { en: 'Just tap water for now, please.', zh: '先来两杯普通饮用水就好。' },
      ],
    },
    {
      meaningZh: '告知现在需要排队等位',
      usageNote: '可以接着问大概要等多久，或者留下名字等叫号。',
      variants: [
        { text: 'There is a short wait for a table right now.', style: 'standard' },
        { text: 'We are packed at the moment, give us about fifteen minutes.', style: 'casual' },
        { text: 'All seats are occupied currently, so seating takes a little while.', style: 'paraphrase' },
      ],
      distractorsZh: ['告知今天餐厅已经打烊', '告知窗边座位已经为您留好', '告知需要提前支付定金'],
      suggestedResponses: [
        { en: 'That is fine, how long is the wait?', zh: '没关系，大概要等多久？' },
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
        english: 'No, we do not have a reservation. A table for two, please.',
        chinese: '没有预约。请给我一张两人桌。',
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

describe('parseAndValidateLessonMaterial (I9)', () => {
  it('normalizes expression text and computes content-word overlap ratio', () => {
    expect(normalizeExpressionText('  A   Table  For TWO, please. ')).toBe(
      'a table for two, please.',
    );
    expect(
      computeContentWordOverlapRatio(
        'Do you want full coverage or basic?',
        'Would you prefer comprehensive protection or minimal insurance?',
      ),
    ).toBeLessThan(0.5);
    expect(
      computeContentWordOverlapRatio(
        'Do you want full coverage or basic?',
        'Do you want full coverage?',
      ),
    ).toBeGreaterThanOrEqual(0.5);
  });

  it('accepts valid I9 material with 7-10 speaking expressions and 3-5 listeningIntents wrapped in json fence', () => {
    const raw = `\`\`\`json\n${JSON.stringify(VALID_MATERIAL)}\n\`\`\``;
    const result = parseAndValidateLessonMaterial(raw);
    expect(result.ok).toBe(true);
    expect(result.data?.groups).toHaveLength(2);
    expect(result.data?.listeningIntents).toHaveLength(3);
    expect(result.data?.dialogue.turns).toHaveLength(10);
  });

  it('rejects material with fewer than 7 speaking expressions or non-speaking role', () => {
    const tooFew = {
      ...VALID_MATERIAL,
      groups: [
        VALID_MATERIAL.groups[0]!,
        {
          ...VALID_MATERIAL.groups[1]!,
          expressions: VALID_MATERIAL.groups[1]!.expressions.slice(0, 2),
        },
      ],
    };
    const res1 = parseAndValidateLessonMaterial(JSON.stringify(tooFew));
    expect(res1.ok).toBe(false);
    expect(res1.errorSummary).toContain('7-10');

    const wrongRole = {
      ...VALID_MATERIAL,
      groups: [
        {
          ...VALID_MATERIAL.groups[0]!,
          expressions: [
            { ...VALID_MATERIAL.groups[0]!.expressions[0]!, role: 'listening' },
            ...VALID_MATERIAL.groups[0]!.expressions.slice(1),
          ],
        },
        VALID_MATERIAL.groups[1]!,
      ],
    };
    const res2 = parseAndValidateLessonMaterial(JSON.stringify(wrongRole));
    expect(res2.ok).toBe(false);
  });

  it('rejects listening intent missing casual variant, duplicate distractor, or high paraphrase overlap', () => {
    const missingCasual = {
      ...VALID_MATERIAL,
      listeningIntents: [
        {
          ...VALID_MATERIAL.listeningIntents[0]!,
          variants: [
            { text: 'How many in your party?', style: 'standard' },
            { text: 'How many guests will be dining together?', style: 'paraphrase' },
            { text: 'What is the size of your dining group?', style: 'paraphrase' },
          ],
        },
        VALID_MATERIAL.listeningIntents[1]!,
        VALID_MATERIAL.listeningIntents[2]!,
      ],
    };
    expect(
      parseAndValidateLessonMaterial(JSON.stringify(missingCasual)).errorSummary,
    ).toContain('casual');

    const dupDistractor = {
      ...VALID_MATERIAL,
      listeningIntents: [
        {
          ...VALID_MATERIAL.listeningIntents[0]!,
          distractorsZh: [
            '询问你们一共几位用餐',
            '询问你要坐室内还是室外',
            '询问是否现在就可以点菜',
          ],
        },
        VALID_MATERIAL.listeningIntents[1]!,
        VALID_MATERIAL.listeningIntents[2]!,
      ],
    };
    expect(
      parseAndValidateLessonMaterial(JSON.stringify(dupDistractor)).errorSummary,
    ).toContain('meaningZh');

    const highOverlapParaphrase = {
      ...VALID_MATERIAL,
      listeningIntents: [
        {
          ...VALID_MATERIAL.listeningIntents[0]!,
          variants: [
            { text: 'Do you want full coverage or basic?', style: 'standard' },
            { text: 'Full coverage or basic?', style: 'casual' },
            { text: 'Would you want full coverage or basic?', style: 'paraphrase' },
          ],
        },
        VALID_MATERIAL.listeningIntents[1]!,
        VALID_MATERIAL.listeningIntents[2]!,
      ],
    };
    expect(
      parseAndValidateLessonMaterial(JSON.stringify(highOverlapParaphrase))
        .errorSummary,
    ).toContain('overlap < 50%');
  });

  it('rejects duplicate normalized expression + usageSlot in same generation', () => {
    const dupGroup = {
      ...VALID_MATERIAL.groups[0]!,
      expressions: [
        VALID_MATERIAL.groups[0]!.expressions[0]!,
        {
          ...VALID_MATERIAL.groups[0]!.expressions[0]!,
          english: '  a table for two, please. ',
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
