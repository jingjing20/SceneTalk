import { parseAndValidateReviewPrompt } from './review-prompt.schema';

describe('review-prompt.schema', () => {
  it('accepts valid varied-context speaking_recall prompt', () => {
    const raw = JSON.stringify({
      itemType: 'speaking_recall',
      promptZh: '在京都酒店办理入住后，前台问你这次打算待几天，请用英文说明停留五天。',
      partnerLineEn: null,
      hintKeywords: ['staying', 'five days'],
      hintPattern: "I'm ___ here for ___.",
      referenceAnswerEn: "I'm staying here for five days.",
    });

    const result = parseAndValidateReviewPrompt(raw, "I'm staying here for a week.");
    expect(result.ok).toBe(true);
    expect(result.data?.itemType).toBe('speaking_recall');
  });

  it('rejects promptZh that leaks the target English expression', () => {
    const raw = JSON.stringify({
      itemType: 'speaking_recall',
      promptZh: '请用英文说出 be responsible for 来介绍你的职责。',
      partnerLineEn: null,
      hintKeywords: ['responsible', 'backend'],
      hintPattern: 'I am ___ for ___.',
      referenceAnswerEn: 'I am responsible for the backend payment service.',
    });

    const result = parseAndValidateReviewPrompt(raw, 'be responsible for');
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('leaked');
  });

  it('enforces partnerLineEn presence for listening_response and null for speaking_recall', () => {
    const missingPartner = JSON.stringify({
      itemType: 'listening_response',
      promptZh: '听服务员问你是否准备好点菜，礼貌请求多给几分钟看菜单。',
      partnerLineEn: null,
      hintKeywords: ['few more minutes', 'menu'],
      hintPattern: 'Could we have ___ to ___?',
      referenceAnswerEn: 'Could we have a few more minutes to look at the menu?',
    });
    expect(
      parseAndValidateReviewPrompt(missingPartner, 'look at the menu').ok,
    ).toBe(false);

    const extraPartner = JSON.stringify({
      itemType: 'speaking_recall',
      promptZh: '走进咖啡馆，告诉店员你们有两位需要靠窗座位。',
      partnerLineEn: 'How many?',
      hintKeywords: ['table', 'for two'],
      hintPattern: 'A table for ___, please.',
      referenceAnswerEn: 'A table for two by the window, please.',
    });
    expect(
      parseAndValidateReviewPrompt(extraPartner, 'A table for two, please.').ok,
    ).toBe(false);
  });
});
