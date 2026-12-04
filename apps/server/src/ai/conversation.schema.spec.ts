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
});
