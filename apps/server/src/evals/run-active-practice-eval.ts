import { classifyTarget } from '../modules/learning/target-verification';
import * as fs from 'fs';
import * as path from 'path';
import { OpenAiCompatibleLlmClient } from '../ai/openai-compatible-llm.client';
import { PracticeEvaluatorService } from '../ai/practice-evaluator.service';
import { getEnv } from '../config/env';

interface PracticeEvalCase {
  id: string;
  selfAssessedLevel: string;
  lessonTitle: string;
  itemType: 'speaking_recall' | 'listening_response';
  promptZh: string;
  partnerLineEn: string;
  referenceAnswerEn: string;
  assistanceLevel: 'none' | 'hint' | 'full_reference';
  userAnswer: string;
  targetExpression?: string;
  expectedTargetStatus?: string;
  expectedOutcome: 'pass' | 'partial' | 'fail';
  mustContainCorrectionKeyword?: string;
  notes?: string;
}

function parseYamlCases(content: string): PracticeEvalCase[] {
  const blocks = content
    .split(/\n(?=- id:)/)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.map((block) => {
    const record: Record<string, string> = {};
    for (const line of block.split('\n')) {
      const cleaned = line.replace(/^- /, '').trim();
      const idx = cleaned.indexOf(':');
      if (idx === -1) continue;
      const key = cleaned.slice(0, idx).trim();
      const rawVal = cleaned.slice(idx + 1).trim();
      record[key] = rawVal.replace(/^"(.*)"$/, '$1');
    }

    return {
      id: record.id ?? 'unknown',
      selfAssessedLevel: record.selfAssessedLevel ?? 'beginner',
      lessonTitle: record.lessonTitle ?? '',
      itemType:
        (record.itemType as PracticeEvalCase['itemType']) || 'speaking_recall',
      promptZh: record.promptZh ?? '',
      partnerLineEn: record.partnerLineEn ?? '',
      referenceAnswerEn: record.referenceAnswerEn ?? '',
      assistanceLevel:
        (record.assistanceLevel as PracticeEvalCase['assistanceLevel']) || 'none',
      userAnswer: record.userAnswer ?? '',
      targetExpression: record.targetExpression,
      expectedTargetStatus: record.expectedTargetStatus,
      expectedOutcome:
        (record.expectedOutcome as PracticeEvalCase['expectedOutcome']) || 'pass',
      mustContainCorrectionKeyword: record.mustContainCorrectionKeyword,
      notes: record.notes,
    };
  });
}

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.LLM_API_KEY) {
    console.error('LLM_API_KEY is empty. Configure .env before running real-model eval.');
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '../../../..');
  const casesPath = path.join(repoRoot, 'evals/active-practice/cases.yaml');
  const reportPath = path.join(repoRoot, 'evals/active-practice/latest-report.md');
  const cases = parseYamlCases(fs.readFileSync(casesPath, 'utf8'));

  const client = new OpenAiCompatibleLlmClient();
  const evaluator = new PracticeEvaluatorService(client);

  const lines: string[] = [
    '# Active Practice Evaluation Report',
    '',
    `- Model: \`${env.LLM_MODEL}\``,
    `- Base URL: \`${env.LLM_BASE_URL}\``,
    `- Executed At: ${new Date().toISOString()}`,
    '',
  ];

  let passed = 0;

  for (const item of cases) {
    lines.push(`## Case: \`${item.id}\``);
    lines.push(`- Prompt: ${item.promptZh}`);
    lines.push(`- User Answer: \`${item.userAnswer}\``);
    if (item.notes) {
      lines.push(`- Notes: ${item.notes}`);
    }

    try {
      const result = await evaluator.evaluate({
        selfAssessedLevel: item.selfAssessedLevel,
        lessonTitle: item.lessonTitle,
        itemType: item.itemType,
        promptZh: item.promptZh,
        partnerLineEn: item.partnerLineEn || null,
        referenceAnswerEn: item.referenceAnswerEn,
        assistanceLevel: item.assistanceLevel,
        userAnswer: item.userAnswer,
        targetExpression: item.targetExpression,
        targetUsageSlot: item.targetExpression ? 'phrase' : undefined,
      });

      const failures: string[] = [];
      if (item.targetExpression) {
        const check = classifyTarget({ expression: item.targetExpression }, item.userAnswer, result);
        lines.push(`- Target: ${item.targetExpression} (${check.targetVerificationStatus}), quote: ${result.matchedUserSegment ?? '—'}`);
        if (item.expectedTargetStatus && check.targetVerificationStatus !== item.expectedTargetStatus) {
          failures.push(`Expected ${item.expectedTargetStatus}, got ${check.targetVerificationStatus}`);
        }
      }
      if (result.outcome !== item.expectedOutcome) {
        failures.push(
          `Expected outcome=${item.expectedOutcome}, got ${result.outcome}`,
        );
      }
      if (item.mustContainCorrectionKeyword) {
        const keyword = item.mustContainCorrectionKeyword.toLowerCase();
        const combined = [
          result.overallFeedback,
          result.naturalRewrite,
          ...result.corrections.flatMap((c) => [
            c.originalSegment,
            c.suggestedSegment,
            c.reasonZh,
          ]),
        ]
          .join(' ')
          .toLowerCase();
        if (!combined.includes(keyword)) {
          failures.push(
            `Expected correction/rewrite to mention "${item.mustContainCorrectionKeyword}"`,
          );
        }
      }

      const ok = failures.length === 0;
      if (ok) passed += 1;

      lines.push(`- Result: **${ok ? 'PASS' : 'ASSERTION_FAILED'}** (outcome=\`${result.outcome}\`)`);
      if (failures.length > 0) {
        lines.push(`- Failures: ${failures.join('; ')}`);
      }
      lines.push(`- Feedback: ${result.overallFeedback}`);
      lines.push(`- Natural Rewrite: ${result.naturalRewrite}`);
      for (const corr of result.corrections) {
        lines.push(
          `  - [${corr.category}] \`${corr.originalSegment}\` -> \`${corr.suggestedSegment}\` (${corr.reasonZh})`,
        );
      }
      lines.push('');
    } catch (error) {
      lines.push(
        `- Result: **FAIL** (${error instanceof Error ? error.message : String(error)})`,
      );
      lines.push('');
    }
  }

  lines.unshift(`Summary: **${passed}/${cases.length} passed**\n`);
  fs.writeFileSync(reportPath, lines.join('\n'), 'utf8');
  console.log(`Eval complete: ${passed}/${cases.length} passed. Report saved to ${reportPath}`);

  if (passed < cases.length) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
