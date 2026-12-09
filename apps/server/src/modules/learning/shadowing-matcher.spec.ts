import { compareShadowingTranscript } from './shadowing-matcher';

describe('compareShadowingTranscript', () => {
  it('treats common contractions as equivalent and ignores case/punctuation', () => {
    const result = compareShadowingTranscript(
      "I'm here for sightseeing.",
      'I am here for sightseeing',
    );

    expect(result.matchRatio).toBe(1);
    expect(result.isCloseMatch).toBe(true);
    expect(result.missingWords).toEqual([]);
    expect(result.extraWords).toEqual([]);
    expect(result.tokens.every((t) => t.status === 'matched')).toBe(true);
  });

  it('marks omitted and substituted words as missing and captures extra words', () => {
    const result = compareShadowingTranscript(
      'Could I get a table for two, please?',
      'Can I get table for two',
    );

    expect(result.isCloseMatch).toBe(false);
    expect(result.matchRatio).toBe(0.63);
    expect(result.missingWords).toEqual(['Could', 'a', 'please']);
    expect(result.extraWords).toEqual(['can']);
    expect(
      result.tokens.filter((t) => t.status === 'missing').map((t) => t.text),
    ).toEqual(['Could', 'a', 'please?']);
  });

  it('handles hyphenated expressions and curly apostrophes cleanly', () => {
    const result = compareShadowingTranscript(
      'We’d like a late check-in, please.',
      'We would like a late check in please',
    );

    expect(result.matchRatio).toBe(1);
    expect(result.isCloseMatch).toBe(true);
    expect(result.missingWords).toEqual([]);
    expect(result.extraWords).toEqual([]);
  });

  it('returns closeMatch=true at or above 0.85 threshold', () => {
    const result = compareShadowingTranscript(
      'Could we have two glasses of tap water, please?',
      'Could we have two glasses of tap water',
    );

    expect(result.matchRatio).toBe(0.89);
    expect(result.isCloseMatch).toBe(true);
    expect(result.missingWords).toEqual(['please']);
  });
});
