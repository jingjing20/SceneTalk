export interface ShadowingTokenDto {
  text: string;
  status: 'matched' | 'missing';
}

export interface ShadowingComparisonResult {
  matchRatio: number;
  isCloseMatch: boolean;
  tokens: ShadowingTokenDto[];
  missingWords: string[];
  extraWords: string[];
}

const CLOSE_MATCH_THRESHOLD = 0.85;

const CONTRACTION_EXPANSIONS: Record<string, string[]> = {
  "i'm": ['i', 'am'],
  "i've": ['i', 'have'],
  "i'll": ['i', 'will'],
  "i'd": ['i', 'would'],
  "you're": ['you', 'are'],
  "you've": ['you', 'have'],
  "you'll": ['you', 'will'],
  "you'd": ['you', 'would'],
  "we're": ['we', 'are'],
  "we've": ['we', 'have'],
  "we'll": ['we', 'will'],
  "we'd": ['we', 'would'],
  "they're": ['they', 'are'],
  "they've": ['they', 'have'],
  "they'll": ['they', 'will'],
  "it's": ['it', 'is'],
  "that's": ['that', 'is'],
  "there's": ['there', 'is'],
  "here's": ['here', 'is'],
  "what's": ['what', 'is'],
  "where's": ['where', 'is'],
  "who's": ['who', 'is'],
  "let's": ['let', 'us'],
  "don't": ['do', 'not'],
  "doesn't": ['does', 'not'],
  "didn't": ['did', 'not'],
  "can't": ['can', 'not'],
  cannot: ['can', 'not'],
  "won't": ['will', 'not'],
  "wouldn't": ['would', 'not'],
  "couldn't": ['could', 'not'],
  "shouldn't": ['should', 'not'],
  "isn't": ['is', 'not'],
  "aren't": ['are', 'not'],
  "wasn't": ['was', 'not'],
  "weren't": ['were', 'not'],
  "haven't": ['have', 'not'],
  "hasn't": ['has', 'not'],
};

function expandWordToCanonicalTokens(rawWord: string): string[] {
  const normalized = rawWord
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');

  if (!normalized) {
    return [];
  }

  const expanded = CONTRACTION_EXPANSIONS[normalized];
  if (expanded) {
    return expanded;
  }

  return normalized
    .replace(/'/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function tokenizeCanonical(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .flatMap((word) => expandWordToCanonicalTokens(word));
}

function computeLcsMatchedIndices(
  target: string[],
  spoken: string[],
): { matchedTarget: Set<number>; matchedSpoken: Set<number> } {
  const n = target.length;
  const m = spoken.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array<number>(m + 1).fill(0),
  );

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      if (target[i - 1] === spoken[j - 1]) {
        dp[i]![j] = dp[i - 1]![j - 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
      }
    }
  }

  const matchedTarget = new Set<number>();
  const matchedSpoken = new Set<number>();
  let i = n;
  let j = m;

  while (i > 0 && j > 0) {
    if (target[i - 1] === spoken[j - 1]) {
      matchedTarget.add(i - 1);
      matchedSpoken.add(j - 1);
      i -= 1;
      j -= 1;
    } else if (dp[i - 1]![j]! >= dp[i]![j - 1]!) {
      i -= 1;
    } else {
      j -= 1;
    }
  }

  return { matchedTarget, matchedSpoken };
}

function cleanDisplayWord(rawWord: string): string {
  return rawWord.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '') || rawWord;
}

export function compareShadowingTranscript(
  targetText: string,
  transcript: string,
): ShadowingComparisonResult {
  const displayEntries: Array<{
    text: string;
    canonicalIndices: number[];
  }> = [];
  const targetCanonical: string[] = [];

  for (const rawWord of targetText.trim().split(/\s+/)) {
    const expanded = expandWordToCanonicalTokens(rawWord);
    if (expanded.length === 0) {
      continue;
    }
    const indices: number[] = [];
    for (const token of expanded) {
      indices.push(targetCanonical.length);
      targetCanonical.push(token);
    }
    displayEntries.push({ text: rawWord, canonicalIndices: indices });
  }

  if (displayEntries.length === 0) {
    return {
      matchRatio: 0,
      isCloseMatch: false,
      tokens: [],
      missingWords: [],
      extraWords: [],
    };
  }

  const spokenCanonical = tokenizeCanonical(transcript);
  const { matchedTarget, matchedSpoken } = computeLcsMatchedIndices(
    targetCanonical,
    spokenCanonical,
  );

  let matchedDisplayCount = 0;
  const missingWords: string[] = [];
  const tokens: ShadowingTokenDto[] = displayEntries.map((entry) => {
    const allMatched = entry.canonicalIndices.every((idx) =>
      matchedTarget.has(idx),
    );
    if (allMatched) {
      matchedDisplayCount += 1;
      return { text: entry.text, status: 'matched' };
    }
    missingWords.push(cleanDisplayWord(entry.text));
    return { text: entry.text, status: 'missing' };
  });

  const extraWords = spokenCanonical.filter((_, idx) => !matchedSpoken.has(idx));
  const matchRatio =
    Math.round((matchedDisplayCount / displayEntries.length) * 100) / 100;

  return {
    matchRatio,
    isCloseMatch: matchRatio >= CLOSE_MATCH_THRESHOLD,
    tokens,
    missingWords,
    extraWords,
  };
}
