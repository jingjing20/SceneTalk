import type { KnowledgeUsageSlot } from '@prisma/client';
import type { PracticeEvaluationOutput } from '../../ai/practice-eval.schema';
import { tokenizeCanonical } from './shadowing-matcher';

const optionalWords = new Set('a an the i you we they he she my your our their his her it'.split(' '));
const particles = new Set(
  'for after in out up off with on at to of into over about from by down back away through under around across along before behind between during without towards past against above below near until since could would how much'.split(' '),
);
const families = [
  'be am is are was were been being',
  'do does did done doing',
  'have has had having',
].map(words => new Set(words.split(' ')));

function forms(word: string) {
  const variants = new Set([word]);
  if (/i(es|ed)$/.test(word)) variants.add(word.slice(0, -3) + 'y');
  for (const suffix of ['ing', 'ed', 'es', 's', 'd']) {
    if (!word.endsWith(suffix) || (suffix === 'd' && !word.endsWith('ed'))) continue;
    const stem = word.slice(0, -suffix.length);
    // Restore the silent e in "using" without accepting "us" as a stem.
    if (suffix === 'ing' && stem.length >= 2) variants.add(stem + 'e');
    if (stem.length < 3) continue;
    variants.add(stem);
    if (suffix === 'ing' || suffix === 'ed') {
      if (/([^aeiou])\1$/.test(stem)) variants.add(stem.slice(0, -1));
    }
  }
  return variants;
}

function matches(target: string, actual: string) {
  if (target === actual) return true;
  const family = families.find(group => group.has(target));
  if (family) return family.has(actual);
  if (target.length <= 2 || particles.has(target) || particles.has(actual)) return false;
  const stems = forms(target);
  return [...forms(actual)].some(form => stems.has(form));
}

// Long patterns allow omissions. Never skip a required particle to get a higher score.
function matchesStructure(target: string[], quote: string[], slot: KnowledgeUsageSlot) {
  if (!target.length) return false;
  const strict = slot === 'phrase' || target.length <= 5;
  let scores = Array<number>(quote.length + 1).fill(0);
  for (const word of target) {
    const required = strict || particles.has(word);
    const next = required ? Array<number>(scores.length).fill(-Infinity) : [...scores];
    quote.forEach((actual, j) => {
      next[j + 1] = Math.max(next[j]!, next[j + 1]!,
        matches(word, actual) ? scores[j]! + 1 : -Infinity);
    });
    scores = next;
  }
  return scores[quote.length]! >= target.length * (strict ? 1 : 0.7);
}

export interface Target {
  expression: string;
  usageSlot?: KnowledgeUsageSlot;
}

export function verifyTargetDemonstration(
  item: Target, matchedSegment: string | null, utterances: string[],
  outcome: string, hasCorrection: boolean,
) {
  if (outcome !== 'pass') return { passed: false, reason: 'outcome_not_pass' };
  if (hasCorrection) return { passed: false, reason: 'has_correction' };
  const quote = tokenizeCanonical(matchedSegment ?? '');
  if (!quote.length) return { passed: false, reason: 'missing_quote' };
  if (!utterances.some(line => {
    const words = tokenizeCanonical(line);
    return words.some((_, i) => quote.every((word, j) => word === words[i + j]));
  })) return { passed: false, reason: 'quote_not_found' };

  const cleaned = item.expression.replace(/\[.*?\]|\.{3}|\b(?:sb|sth)\.|\b(?:someone|something|one['’]s)\b/gi, ' ');
  const target = tokenizeCanonical(cleaned).filter(word => !optionalWords.has(word));
  return matchesStructure(target, quote, item.usageSlot ?? 'phrase')
    ? { passed: true }
    : { passed: false, reason: 'structure_mismatch' };
}

export type VerificationStatus = 'verified' | 'verification_failed' | 'synonym_pass' | 'not_applicable';

export function classifyTarget(item: Target, answer: string, result: PracticeEvaluationOutput): {
  targetDemonstrated: boolean | null;
  targetVerificationStatus: VerificationStatus;
  matchedUserSegment: string | null;
} {
  if (result.outcome !== 'pass' || result.usedTargetExpression === false) {
    return {
      targetDemonstrated: false, matchedUserSegment: null,
      targetVerificationStatus: result.outcome === 'pass' ? 'synonym_pass' : 'not_applicable',
    };
  }
  const { passed } = verifyTargetDemonstration(item, result.matchedUserSegment,
    [answer], result.outcome, result.corrections.length > 0);
  return {
    targetDemonstrated: passed ? true : null,
    targetVerificationStatus: passed ? 'verified' : 'verification_failed',
    matchedUserSegment: passed ? result.matchedUserSegment : null,
  };
}
