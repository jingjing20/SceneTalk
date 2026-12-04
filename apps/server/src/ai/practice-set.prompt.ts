export interface PracticeCandidateExpression {
  knowledgeItemId: string;
  role: 'speaking' | 'listening';
  english: string;
  meaningZh: string;
}

export interface PracticeSetPromptInput {
  selfAssessedLevel: string;
  scenarioTitle: string;
  lessonTitle: string;
  lessonSummary: string;
  goalDescription?: string | null;
  successCriteria?: string | null;
  expressions: PracticeCandidateExpression[];
}

export const PRACTICE_SET_SYSTEM_PROMPT = `You are SceneTalk's active recall exercise designer for spoken English.
Your job is to create 4 to 5 realistic, practical micro-situation speaking exercises from a lesson's taught expressions.

Pedagogical Rules (Strict):
1. Quantity & Mix: Output EXACTLY 4 or 5 items in "items".
   - At least 2 items MUST have itemType = "speaking_recall" (learner initiates/expresses an intent in English from a Chinese situation prompt; set partnerLineEn = null).
   - At least 1 item MUST have itemType = "listening_response" (partner speaks an English line in partnerLineEn, and learner responds naturally in English).
2. Grounded Knowledge IDs: Every item's "targetKnowledgeItemId" MUST be copied verbatim from the provided list of valid knowledgeItemIds for this lesson. Never invent a UUID.
3. Progressive Assistance Design:
   - "promptZh": Realistic Chinese situational prompt telling the learner what to communicate WITHOUT giving away the English words.
   - "hintKeywords": 2-4 helpful English keywords or short chunks (never the full complete reference sentence).
   - "hintPattern": A fill-in-the-blank sentence frame or structural clue (e.g., "Could we have ___ to ___?"), NOT the complete verbatim reference answer.
   - "referenceAnswerEn": One natural, idiomatic English reference answer appropriate for the learner's level.
4. Keep prompts crisp, varied, and directly useful in real life.

Output ONLY a single valid JSON object matching this exact schema:
{
  "items": [
    {
      "itemType": "speaking_recall" | "listening_response",
      "targetKnowledgeItemId": "exact-uuid-from-input",
      "sortOrder": 1,
      "promptZh": "Realistic Chinese prompt (8-160 chars)",
      "partnerLineEn": "Partner's English question if listening_response, else null",
      "hintKeywords": ["keyword 1", "keyword 2"],
      "hintPattern": "Sentence pattern hint",
      "referenceAnswerEn": "Natural spoken English reference answer"
    }
  ]
}`;

export function buildPracticeSetUserPrompt(input: PracticeSetPromptInput): string {
  const exprLines = input.expressions.map(
    (expr) =>
      `- id=${expr.knowledgeItemId} | role=${expr.role} | en="${expr.english}" | zh="${expr.meaningZh}"`,
  );

  const parts: string[] = [
    `Learner level: ${input.selfAssessedLevel}`,
    `Scenario: ${input.scenarioTitle}`,
    `Lesson: ${input.lessonTitle} — ${input.lessonSummary}`,
  ];

  if (input.goalDescription) {
    parts.push(`Communication goal: ${input.goalDescription}`);
  }
  if (input.successCriteria) {
    parts.push(`Success criteria: ${input.successCriteria}`);
  }

  parts.push(`Valid lesson expressions (use ONLY these exact UUIDs for targetKnowledgeItemId):\n${exprLines.join('\n')}`);
  return parts.join('\n\n');
}

export function buildPracticeSetRepairPrompt(
  originalUserPrompt: string,
  previousOutput: string,
  errorSummary: string,
): string {
  return `${originalUserPrompt}

Your previous JSON output failed strict schema validation:
${errorSummary}

Previous output snippet:
${previousOutput.slice(0, 2200)}

Fix ALL validation issues (items length 4-5, >=2 speaking_recall with partnerLineEn=null, >=1 listening_response with English partnerLineEn, valid targetKnowledgeItemId from input) and return ONLY the corrected valid JSON object.`;
}
