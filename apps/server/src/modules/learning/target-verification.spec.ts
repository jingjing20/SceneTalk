import { classifyTarget, verifyTargetDemonstration } from './target-verification';
import { practiceEvaluationOutputSchema } from '../../ai/practice-eval.schema';

const expression = 'be responsible for';
const quote = "I'm mainly responsible for maintaining our build pipeline.";
const result = {
  outcome: 'pass' as const, overallFeedback: '已经清晰地表达了工作职责。',
  naturalRewrite: quote, usedTargetExpression: true, matchedUserSegment: quote, corrections: [],
};

it.each([
  [expression, quote, true],
  ['look after', 'I was looking after my sister yesterday.', true],
  ['look after', "I'm looking for my keys.", false],
  ['look for', 'Please look after my dog.', false],
  [expression, "I'm a responsible employee.", false],
  [expression, "I manage the frontend team.", false],
  ['use up', 'I am using up my savings.', true],
  ['use up', 'I used up my savings.', true],
  ['use up', 'I am using my savings.', false],
  ['use up', 'Please pick us up.', false],
  ['use up', 'I am using it for work.', false],
  ['plan ahead', 'We planned ahead.', true],
] as const)('checks %s against %s', (target, line, expected) => {
  expect(verifyTargetDemonstration({expression: target}, line, [line], 'pass', false).passed).toBe(expected);
});

it('rejects fabricated evidence, cross-turn splicing and correction conflicts', () => {
  expect(classifyTarget({expression}, 'Thanks', result)).toMatchObject({
    targetDemonstrated: null, targetVerificationStatus:'verification_failed', matchedUserSegment:null,
  });
  expect(verifyTargetDemonstration({expression}, quote, ["I'm mainly", "responsible for maintaining our build pipeline."], 'pass', false).reason).toBe('quote_not_found');
  expect(verifyTargetDemonstration({expression}, quote, [quote], 'pass', true).reason).toBe('has_correction');
  expect(classifyTarget({expression}, 'I lead', {...result, usedTargetExpression:false, matchedUserSegment:null}).targetVerificationStatus).toBe('synonym_pass');
});

it('requires a quote exactly when the model claims target use', () => {
  expect(practiceEvaluationOutputSchema.safeParse({...result,matchedUserSegment:null}).success).toBe(false);
  expect(practiceEvaluationOutputSchema.safeParse({...result,usedTargetExpression:false}).success).toBe(false);
});

it.each(['partial','fail'] as const)('prioritizes %s over positive model claims', outcome => {
  expect(classifyTarget({expression}, quote, {...result,outcome})).toEqual({
    targetDemonstrated: false, targetVerificationStatus: 'not_applicable', matchedUserSegment: null,
  });
});
