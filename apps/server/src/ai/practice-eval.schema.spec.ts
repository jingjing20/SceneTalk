import { randomUUID } from 'crypto';
import { parseAndValidatePracticeEvaluation } from './practice-eval.schema';
import { parseAndValidatePracticeSet } from './practice-set.schema';

describe('Practice AI Schemas', () => {
  it('validates a compliant 4-item practice set against lesson knowledgeItemIds', () => {
    const id1 = randomUUID();
    const id2 = randomUUID();
    const validIds = new Set([id1, id2]);
    const payload = {
      items: [
        {
          itemType: 'speaking_recall',
          targetKnowledgeItemId: id1,
          sortOrder: 1,
          promptZh: '走进餐厅时，向服务员礼貌说明需要一张两人桌。',
          partnerLineEn: null,
          hintKeywords: ['table', 'for two'],
          hintPattern: 'A table for ___, please.',
          referenceAnswerEn: 'A table for two, please.',
        },
        {
          itemType: 'speaking_recall',
          targetKnowledgeItemId: id2,
          sortOrder: 2,
          promptZh: '告诉服务员你只需要普通饮用水即可。',
          partnerLineEn: null,
          hintKeywords: ['tap water', 'please'],
          hintPattern: 'Just ___, please.',
          referenceAnswerEn: 'Just tap water, please.',
        },
        {
          itemType: 'listening_response',
          targetKnowledgeItemId: id1,
          sortOrder: 3,
          promptZh: '听懂迎宾员询问同行人数，并自然回应是两个人。',
          partnerLineEn: 'Good evening! How many in your party?',
          hintKeywords: ['table', 'two'],
          hintPattern: 'Just ___ of us / A table for ___.',
          referenceAnswerEn: 'Hi, a table for two, please.',
        },
        {
          itemType: 'listening_response',
          targetKnowledgeItemId: id2,
          sortOrder: 4,
          promptZh: '服务员问你要不要先点喝的，表示只要免费饮用水。',
          partnerLineEn: 'Can I start you off with something to drink?',
          hintKeywords: ['just', 'tap water'],
          hintPattern: 'Just ___, thanks.',
          referenceAnswerEn: 'Just tap water for now, please.',
        },
      ],
    };

    const result = parseAndValidatePracticeSet(JSON.stringify(payload), validIds);
    expect(result.ok).toBe(true);
    expect(result.data?.items).toHaveLength(4);
  });

  it('rejects practice set with unknown targetKnowledgeItemId', () => {
    const validIds = new Set([randomUUID()]);
    const unknownId = randomUUID();
    const payload = {
      items: Array.from({ length: 4 }, (_, i) => ({
        itemType: i < 2 ? 'speaking_recall' : 'listening_response',
        targetKnowledgeItemId: unknownId,
        sortOrder: i + 1,
        promptZh: '请用英文礼貌向服务员表达你的需求。',
        partnerLineEn: i < 2 ? null : 'Anything to drink?',
        hintKeywords: ['water', 'please'],
        hintPattern: 'Just ___, please.',
        referenceAnswerEn: 'Just tap water, please.',
      })),
    };

    const result = parseAndValidatePracticeSet(JSON.stringify(payload), validIds);
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('not from this lesson');
  });

  it('rejects partial or fail evaluation when corrections is empty', () => {
    const invalid = {
      outcome: 'fail',
      overallFeedback: '这次回答偏题了，没有回应点餐需求。',
      naturalRewrite: 'A table for two, please.',
      corrections: [],
    };
    const result = parseAndValidatePracticeEvaluation(JSON.stringify(invalid));
    expect(result.ok).toBe(false);
    expect(result.errorSummary).toContain('at least 1 grounded correction');
  });

  it('accepts pass evaluation with empty corrections', () => {
    const valid = {
      outcome: 'pass',
      overallFeedback: '表达非常自然礼貌，完全达到沟通目的。',
      naturalRewrite: 'Hi, could we get a table for two?',
      corrections: [],
    };
    const result = parseAndValidatePracticeEvaluation(JSON.stringify(valid));
    expect(result.ok).toBe(true);
    expect(result.data?.outcome).toBe('pass');
  });
});
