import { parseAndValidatePracticeEvaluation } from './practice-eval.schema';

describe('Practice Evaluation AI Schema', () => {
  it('rejects partial or fail evaluation when corrections is empty', () => {
    const invalid = {
      outcome: 'fail',
      overallFeedback: '这次回答偏题了，没有回应点餐需求。',
      naturalRewrite: 'A table for two, please.',
      usedTargetExpression: false, matchedUserSegment: null,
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
      usedTargetExpression: false, matchedUserSegment: null,
      corrections: [],
    };
    const result = parseAndValidatePracticeEvaluation(JSON.stringify(valid));
    expect(result.ok).toBe(true);
    expect(result.data?.outcome).toBe('pass');
  });
});
