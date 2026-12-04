export interface ReviewPromptInput {
  selfAssessedLevel: string;
  expression: string;
  usageSlot: string;
  meaningZh: string;
  usageNote: string;
  exampleEn: string;
  sourceLessonTitle: string | null;
  latestError?: {
    wrongText: string;
    correctedText: string;
    reasonZh: string;
  } | null;
}

export const REVIEW_PROMPT_SYSTEM_PROMPT = `You are a practical English spaced-review question designer inside SceneTalk.
Your task is to generate ONE fresh, varied-context active recall review item for a specific target expression so the learner proves they can actively use it without memorizing a static textbook line.

Rules:
1. Output strictly valid JSON matching the requested schema. No markdown fences or extra text.
2. NEVER reveal or copy the target English expression inside promptZh. Write promptZh in natural Chinese describing a slightly varied, realistic situation (different details from exampleEn).
3. If latestError is provided, design the situation so the learner naturally practices avoiding that specific past mistake.
4. Choose itemType:
   - "speaking_recall" (partnerLineEn MUST be null): describe a situation where the learner initiates or states the expression.
   - "listening_response" (partnerLineEn MUST be a realistic English partner utterance): learner hears partnerLineEn and responds using the target expression.
5. Progressive assistance:
   - hintKeywords: 2-4 short English keywords/phrases
   - hintPattern: a fill-in-the-blank sentence frame (must NOT copy full referenceAnswerEn verbatim)
   - referenceAnswerEn: one natural spoken English answer fitting the new situation
6. Never include emojis.`;

export function buildReviewPromptUserPrompt(input: ReviewPromptInput): string {
  const errorContext = input.latestError
    ? `Past Learner Mistake to Target:
- Wrong: ${input.latestError.wrongText}
- Better: ${input.latestError.correctedText}
- Reason: ${input.latestError.reasonZh}`
    : 'Past Learner Mistake: None (verify independent recall in a fresh micro-context)';

  return `Learner level: ${input.selfAssessedLevel}
Source Lesson: ${input.sourceLessonTitle ?? 'General daily/work communication'}
Target Expression: ${input.expression} (${input.usageSlot})
Meaning (ZH): ${input.meaningZh}
Usage Note: ${input.usageNote}
Original Textbook Example (do NOT copy verbatim; vary the details): ${input.exampleEn}
${errorContext}

Return JSON:
{
  "itemType": "speaking_recall | listening_response",
  "promptZh": "Varied realistic Chinese micro-situation (10-180 chars, MUST NOT include target English expression)",
  "partnerLineEn": "English partner line if listening_response, else null",
  "hintKeywords": ["2-4 short English keywords"],
  "hintPattern": "Sentence frame hint (4-140 chars)",
  "referenceAnswerEn": "Natural spoken English reference answer (4-220 chars)"
}`;
}

export function buildReviewPromptRepairPrompt(
  originalUserPrompt: string,
  previousOutput: string,
  errorSummary: string,
): string {
  return `${originalUserPrompt}

Your previous JSON output failed validation:
${errorSummary}

Previous invalid output:
${previousOutput.slice(0, 1200)}

Fix all issues (especially making sure promptZh contains zero leaked target English expression) and return strictly valid JSON only.`;
}
