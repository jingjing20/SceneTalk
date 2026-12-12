import { submitListeningCheckSchema } from '../learning/learning.dto';
import { submitListeningReviewAttemptSchema } from './review.dto';
import { deriveKnowledgeMastery, MasteryEvent } from './mastery-rules';

type Evidence = Extract<MasteryEvent, { kind: 'evidence' }>;
const at = (hours: number) => new Date(hours * 3600000);
const pass = (hour: number, overrides: Partial<Evidence> = {}): Evidence => ({
  kind: 'evidence', id: String(hour), createdAt: at(hour),
  sourceType: 'review', reviewMode: 'blind', assistanceLevel: 'none',
  outcome: 'pass', targetDemonstrated: true, ...overrides,
});
const derive = (...events: MasteryEvent[]) =>
  deriveKnowledgeMastery({ hasExposure: false, events });
const retained = [0, 72, 240, 576, 1296].map(h => pass(h));
const due = 2736;
const drill = pass(due, { reviewMode: 'drill', outcome: 'fail' });

it('keeps a protected 60d item on 72h probation through replay and early passes', () => {
  const events = [...retained, drill];
  expect(derive(...events)).toMatchObject({
    nextReviewAt: at(due), retainedStreak: 4, hasUnresolvedError: false,
  });
  events.push(pass(due + 1));
  expect(derive(...events).nextReviewAt).toEqual(at(due + 73));
  events.push(pass(due + 25), pass(due + 26, { sourceType: 'conversation', reviewMode: null }));
  expect(derive(...events.reverse())).toMatchObject({
    nextReviewAt: at(due + 97), retainedStreak: 4, masteryState: 'retained',
  });
  expect(derive(...events, pass(due + 97)).nextReviewAt).toEqual(at(due + 97 + 1440));
});

it.each([1, 2, 3])('preserves the original promotion decision for retained step %i', step => {
  const history = retained.slice(0, step + 1);
  const start = history[step]!.createdAt.getTime() / 3600000;
  const hours = [7, 14, 30][step - 1]! * 24;
  const nextHours = [14, 30, 60][step - 1]! * 24;
  const deadline = start + hours;
  const guard = (h: number) => pass(h, { reviewMode: 'drill', assistanceLevel: 'hint' });

  for (const early of [start + 2, deadline - 1]) {
    const events = [...history, guard(early - 1), pass(early)];
    expect(derive(...events)).toMatchObject({
      retainedStreak: step, nextReviewAt: at(early + 72), promotionBlock: 'recent_drill',
    });
    const retest = early + 72;
    expect(derive(...events, pass(retest))).toMatchObject({
      retainedStreak: step, nextReviewAt: at(retest + hours), promotionBlock: 'early',
    });
    expect(derive(...events, pass(retest), pass(retest + hours))).toMatchObject({
      retainedStreak: step + 1, scheduledIntervalHours: nextHours,
    });

    // Re-trigger the guard after its first 72h deadline, then pass early.
    events.push(guard(retest), pass(retest + 1), pass(retest + 26));
    expect(derive(...events).nextReviewAt).toEqual(at(retest + 98));
    expect(derive(...events, pass(retest + 98))).toMatchObject({
      retainedStreak: step, scheduledIntervalHours: hours,
    });
  }

  const onTime = [...history, guard(deadline - 1), pass(deadline)];
  expect(derive(...onTime, pass(deadline + 72))).toMatchObject({
    retainedStreak: step + 1, scheduledIntervalHours: nextHours, promotionBlock: null,
  });
  expect(derive(...onTime, pass(deadline + 24), pass(deadline + 96)).retainedStreak)
    .toBe(step + 1);
});

it('keeps early or recently assisted passes out of independent/retained', () => {
  const first = pass(0, { reviewMode: 'drill' });
  expect(derive(first, pass(3)).masteryState).toBe('assisted');
  expect(derive(first, pass(4)).masteryState).toBe('independent');
  expect(derive(pass(0), pass(0.1)).masteryState).toBe('independent');
  expect(derive(pass(0), pass(71, {reviewMode:'drill'}), pass(72)).masteryState).toBe('independent');
  const partial = [...retained, pass(due, { outcome: 'partial', targetDemonstrated: false })];
  expect(derive(...partial).nextReviewAt).toEqual(at(due + 4));
  const early = [...partial, pass(due + 4)];
  expect(derive(...early)).toMatchObject({ masteryState: 'independent', nextReviewAt: at(due + 76) });
  expect(derive(...early, pass(due + 76)).retainedStreak).toBe(1);
});

it('prioritizes first drill outcome and isolates subsequent errors', () => {
  for (const [outcome, targetDemonstrated, masteryState] of [
    ['partial', false, 'assisted'], ['fail', false, 'exposed'],
    ['pass', false, 'exposed'], ['pass', true, 'assisted'],
  ] as const) {
    expect(derive(pass(0, {reviewMode:'drill', outcome, targetDemonstrated}))).toMatchObject({
      masteryState, nextReviewAt: masteryState === 'assisted' ? at(4) : null,
    });
  }
});

it('separates legacy, session, listening and blind assistance', () => {
  const legacy = pass(due, { reviewMode: null, targetDemonstrated: null });
  expect(derive(legacy).masteryState).toBe('assisted');
  expect(derive(...retained, legacy).nextReviewAt).toEqual(at(due + 72));
  const assisted = pass(due, { assistanceLevel: 'full_reference' });
  expect(derive(...retained, assisted)).toMatchObject({ masteryState:'assisted', nextReviewAt: at(due+4) });
  expect(derive(...retained, {...assisted, assistanceLevel:'hint'})).toMatchObject({
    masteryState:'independent', nextReviewAt: at(due+72),
  });
  expect(derive(...retained, {...assisted, sourceType:'practice', reviewMode:null}).masteryState).toBe('assisted');
  expect(derive(...retained, {...assisted, sourceType:'conversation', reviewMode:null}).nextReviewAt).toEqual(at(due));
});

it('does not count failed verification as a synonym or an independent pass', () => {
  const events = [pass(0, {assistanceLevel:'hint'})];
  let h = 4;
  for (const d of [1,3,7,14,30,30]) {
    events.push(pass(h, {targetDemonstrated: null, targetVerificationFailed:true}));
    expect(derive(...events).nextReviewAt).toEqual(at(h+4));
    h += 4;
    events.push(pass(h, {targetDemonstrated: false}));
    h += d*24;
    expect(derive(...events)).toMatchObject({masteryState:'assisted', nextReviewAt: at(h)});
  }
});

it('normalizes old flags while keeping explicit full reference on both listening paths', () => {
  const input = {
    answerType:'listening_choice', variantId:'v1', selectedOptionId:'a',
    knowledgeItemId:'11111111-1111-4111-8111-111111111111', idempotencyKey:'123456789',
  };
  for (const schema of [submitListeningCheckSchema, submitListeningReviewAttemptSchema]) {
    expect(schema.safeParse(input).success).toBe(false);
    expect(schema.parse({...input, usedAssistance:true}).assistanceLevel).toBe('hint');
    expect(schema.parse({...input, usedAssistance:false}).assistanceLevel).toBe('none');
    expect(schema.parse({...input, usedAssistance:false, assistanceLevel:'full_reference'}).assistanceLevel)
      .toBe('full_reference');
    expect(schema.safeParse({...input, assistanceLevel:'auto'}).success).toBe(false);
  }
});
