import * as fs from 'fs';
import * as path from 'path';
import { OpenAiCompatibleLlmClient } from '../ai/openai-compatible-llm.client';
import { ReviewPromptGeneratorService } from '../ai/review-prompt-generator.service';
import { getEnv } from '../config/env';

interface ReviewPromptEvalCase {
  id: string;
  selfAssessedLevel: string;
  expression: string;
  usageSlot: string;
  meaningZh: string;
  usageNote: string;
  exampleEn: string;
  sourceLessonTitle: string;
  latestErrorWrong?: string;
  latestErrorCorrected?: string;
  latestErrorReason?: string;
  notes?: string;
}

function parseYamlCases(content: string): ReviewPromptEvalCase[] {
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
      expression: record.expression ?? '',
      usageSlot: record.usageSlot ?? 'sentence',
      meaningZh: record.meaningZh ?? '',
      usageNote: record.usageNote ?? '',
      exampleEn: record.exampleEn ?? '',
      sourceLessonTitle: record.sourceLessonTitle ?? '',
      latestErrorWrong: record.latestErrorWrong,
      latestErrorCorrected: record.latestErrorCorrected,
      latestErrorReason: record.latestErrorReason,
      notes: record.notes,
    };
  });
}

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.LLM_API_KEY) {
    console.error('LLM_API_KEY is empty. Configure .env before running review-prompt eval.');
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '../../../..');
  const casesPath = path.join(repoRoot, 'evals/review-prompt/cases.yaml');
  const reportPath = path.join(repoRoot, 'evals/review-prompt/latest-report.md');
  const cases = parseYamlCases(fs.readFileSync(casesPath, 'utf8'));

  const client = new OpenAiCompatibleLlmClient();
  const generator = new ReviewPromptGeneratorService(client);

  const lines: string[] = [
    '# Review Prompt Generation Evaluation Report',
    '',
    `- Model: \`${env.LLM_MODEL}\``,
    `- Base URL: \`${env.LLM_BASE_URL}\``,
    `- Executed At: ${new Date().toISOString()}`,
    '',
  ];

  let passed = 0;

  for (const item of cases) {
    lines.push(`## Case: \`${item.id}\``);
    lines.push(`- Target Expression: \`${item.expression}\``);
    if (item.notes) {
      lines.push(`- Notes: ${item.notes}`);
    }

    try {
      const result = await generator.generate({
        selfAssessedLevel: item.selfAssessedLevel,
        expression: item.expression,
        usageSlot: item.usageSlot,
        meaningZh: item.meaningZh,
        usageNote: item.usageNote,
        exampleEn: item.exampleEn,
        sourceLessonTitle: item.sourceLessonTitle || null,
        latestError:
          item.latestErrorWrong && item.latestErrorCorrected
            ? {
                wrongText: item.latestErrorWrong,
                correctedText: item.latestErrorCorrected,
                reasonZh: item.latestErrorReason ?? '',
              }
            : null,
      });

      const failures: string[] = [];
      if (result.hintPattern === result.referenceAnswerEn) {
        failures.push('hintPattern copied referenceAnswerEn verbatim');
      }

      const ok = failures.length === 0;
      if (ok) passed += 1;

      lines.push(`- Result: **${ok ? 'PASS' : 'ASSERTION_FAILED'}** (type=\`${result.itemType}\`)`);
      if (failures.length > 0) lines.push(`- Failures: ${failures.join('; ')}`);
      lines.push(`- Prompt (ZH): ${result.promptZh}`);
      if (result.partnerLineEn) {
        lines.push(`- Partner Line (EN): ${result.partnerLineEn}`);
      }
      lines.push(`- Hint Keywords: \`${result.hintKeywords.join(', ')}\``);
      lines.push(`- Hint Pattern: \`${result.hintPattern}\``);
      lines.push(`- Reference Answer (EN): \`${result.referenceAnswerEn}\``);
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
  console.log(`Review prompt eval complete: ${passed}/${cases.length} passed. Report saved to ${reportPath}`);

  if (passed < cases.length) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
