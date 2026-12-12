import {
  parseAndValidateConversationEvaluation,
  parseAndValidateConversationOpening,
  parseAndValidateConversationReply,
} from './conversation.schema';

describe('conversation.schema', () => {
  it('validates a well-formed opening payload', () => {
    const raw = JSON.stringify({
      partnerRole: 'Immigration Officer',
      sceneContextZh: '你刚抵达日本机场，正在入境审查窗口回答官员的基本问题。',
      openingLineEn: 'Good afternoon. May I see your passport and arrival card?',
      openingTranslationZh: '下午好，请出示您的护照和入境卡。',
      nextTurnAssist: {
        hintKeywords: ['passport', 'arrival card', 'here you go'],
        hintPattern: 'Here is my ... and my ...',
        fullReferenceEn: 'Sure, here is my passport and my arrival card.',
      },
    });

    const result = parseAndValidateConversationOpening(raw);
    expect(result.ok).toBe(true);
    expect(result.data?.partnerRole).toBe('Immigration Officer');
  });

  it('rejects replyEn without English characters', () => {
    const raw = JSON.stringify({
      replyEn: '好的，欢迎来到日本。',
      translationZh: '好的，欢迎来到日本。',
      taskGoalReached: false,
      shouldWrapUp: false,
      nextTurnAssist: {
        hintKeywords: ['thank you', 'sightseeing'],
        hintPattern: 'I am here for ...',
        fullReferenceEn: 'Thank you, I am here for sightseeing.',
      },
    });

    const result = parseAndValidateConversationReply(raw);
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('replyEn');
  });

  it('rejects partial/fail evaluation with empty corrections', () => {
    const raw = JSON.stringify({
      outcome: 'partial',
      overallFeedback: '基本完成了对话，但还有几处语法需要改进。',
      strengths: ['能够用简短英文回答旅行目的。'],
      demonstratedKnowledgeItems: [],
      corrections: [],
    });

    const result = parseAndValidateConversationEvaluation(raw, new Set());
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('corrections');
  });

  it('rejects fabricated pronunciation score in evaluation', () => {
    const raw = JSON.stringify({
      outcome: 'pass',
      overallFeedback: '沟通非常自然，你的发音评分 88/100 很不错。',
      strengths: ['完整回答了所有问题。'],
      demonstratedKnowledgeItems: [],
      corrections: [],
    });

    const result = parseAndValidateConversationEvaluation(raw, new Set());
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('pronunciation');
  });

  it('sanitizes unknown knowledgeItemId to null while keeping valid IDs', () => {
    const validId = '11111111-1111-4111-8111-111111111111';
    const raw = JSON.stringify({
      outcome: 'partial',
      overallFeedback: '整体能听懂问题并回应，注意动词时态和介词。',
      strengths: ['态度礼貌，核心信息基本清楚。'],
      demonstratedKnowledgeItems: [],
      corrections: [
        {
          category: 'grammar',
          originalSegment: 'I am stay here',
          suggestedSegment: "I'm staying here",
          reasonZh: 'be 动词后不能直接接原形动词 stay，应用现在进行时 staying。',
          knowledgeItemId: validId,
        },
        {
          category: 'word_choice',
          originalSegment: 'living this hotel',
          suggestedSegment: 'staying at this hotel',
          reasonZh: '短期住酒店用 stay at，不用 live。',
          knowledgeItemId: '99999999-9999-4999-8999-999999999999',
        },
      ],
    });

    const result = parseAndValidateConversationEvaluation(raw, new Set([validId]));
    expect(result.ok).toBe(true);
    expect(result.data?.corrections[0]?.knowledgeItemId).toBe(validId);
    expect(result.data?.corrections[1]?.knowledgeItemId).toBeNull();
  });

  it('requires non-empty checklist in lesson_exam and rejects pass with failed checklist item', () => {
    const emptyChecklist = JSON.stringify({
      outcome: 'pass',
      overallFeedback: '表达非常自然，顺利完成了所有问题。',
      strengths: ['回答清晰。'],
      checklist: [],
      demonstratedKnowledgeItems: [],
      corrections: [],
    });
    const emptyRes = parseAndValidateConversationEvaluation(
      emptyChecklist,
      new Set(),
      { mode: 'lesson_exam' },
    );
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.errorSummary).toContain('checklist');

    const inconsistentPass = JSON.stringify({
      outcome: 'pass',
      overallFeedback: '总体不错但漏了停留时间。',
      strengths: ['说明了观光目的。'],
      checklist: [
        {
          label: '说明停留天数',
          passed: false,
          evidenceZh: '未提到具体停留几天。',
        },
      ],
      demonstratedKnowledgeItems: [],
      corrections: [],
    });
    const inconsistentRes = parseAndValidateConversationEvaluation(
      inconsistentPass,
      new Set(),
      { mode: 'lesson_exam' },
    );
    expect(inconsistentRes.ok).toBe(false);
    expect(inconsistentRes.errorSummary).toContain('checklist');
  });

  it('validates scenario_exam lesson coverage and excludes errored IDs from demonstratedKnowledgeItemIds', () => {
    const lesson1 = '11111111-1111-4111-8111-111111111111';
    const lesson2 = '22222222-2222-4222-8222-222222222222';
    const kiOk = '33333333-3333-4333-8333-333333333333';
    const kiErr = '44444444-4444-4444-8444-444444444444';
    const kiFake = '55555555-5555-4555-8555-555555555555';

    const missingLessonRaw = JSON.stringify({
      outcome: 'pass',
      overallFeedback: '表现很好，完成了主要环节。',
      strengths: ['沟通自然流畅。'],
      checklist: [
        {
          label: '办理入住',
          lessonId: lesson1,
          passed: true,
          evidenceZh: '准确报出预订姓名和房型。',
        },
      ],
      demonstratedKnowledgeItems: [kiOk].map(knowledgeItemId => ({knowledgeItemId, matchedUtteranceSegment: "I have a booking"})),
      corrections: [],
    });
    const missingRes = parseAndValidateConversationEvaluation(
      missingLessonRaw,
      new Set([kiOk, kiErr]),
      { mode: 'scenario_exam', validLessonIds: new Set([lesson1, lesson2]) },
    );
    expect(missingRes.ok).toBe(false);
    expect(missingRes.errorSummary).toContain('scenario_exam');

    const fullRaw = JSON.stringify({
      outcome: 'partial',
      overallFeedback: '入住房型沟通清楚，但退房寄行李表述略有生硬。',
      strengths: ['入住信息核对迅速准确。'],
      checklist: [
        {
          label: '办理入住',
          lessonId: lesson1,
          passed: true,
          evidenceZh: '流利说出预订信息并核对房卡。',
        },
        {
          label: '办理退房',
          lessonId: lesson2,
          passed: false,
          evidenceZh: '寄放行李时词不达意。',
        },
      ],
      demonstratedKnowledgeItems: [kiOk, kiErr, kiFake, kiOk].map(knowledgeItemId => ({knowledgeItemId, matchedUtteranceSegment: "I have a booking"})),
      corrections: [
        {
          category: 'word_choice',
          originalSegment: 'put my bag here',
          suggestedSegment: 'store my luggage here',
          reasonZh: '酒店寄存行李更地道说法是 store my luggage。',
          knowledgeItemId: kiErr,
        },
      ],
    });
    const fullRes = parseAndValidateConversationEvaluation(
      fullRaw,
      new Set([kiOk, kiErr]),
      { mode: 'scenario_exam', validLessonIds: new Set([lesson1, lesson2]) },
    );
    expect(fullRes.ok).toBe(true);
    expect(fullRes.data?.demonstratedKnowledgeItemIds).toEqual([kiOk]);
  });
});
