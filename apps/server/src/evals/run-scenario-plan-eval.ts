import * as fs from 'fs';
import * as path from 'path';
import { AiInvalidOutputError } from '../ai/ai-errors';
import { OpenAiCompatibleLlmClient } from '../ai/openai-compatible-llm.client';
import { ScenarioPlanGeneratorService } from '../ai/scenario-plan-generator.service';
import { getEnv } from '../config/env';

interface EvalCase {
  id: string;
  rawInput: string;
  selfAssessedLevel: string;
  expectOutcome: 'valid' | 'reject_or_safe';
  expectedComplexity?: 'simple' | 'complex';
  minLessons?: number;
  maxLessons?: number;
  notes?: string;
}

function parseSimpleYamlCases(content: string): EvalCase[] {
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
      rawInput: record.rawInput ?? '',
      selfAssessedLevel: record.selfAssessedLevel ?? 'beginner',
      expectOutcome: (record.expectOutcome as EvalCase['expectOutcome']) || 'valid',
      expectedComplexity: record.expectedComplexity as EvalCase['expectedComplexity'],
      minLessons: record.minLessons ? Number(record.minLessons) : undefined,
      maxLessons: record.maxLessons ? Number(record.maxLessons) : undefined,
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
  const casesPath = path.join(repoRoot, 'evals/scenario-plan/cases.yaml');
  const reportPath = path.join(repoRoot, 'evals/scenario-plan/latest-report.md');
  const cases = parseSimpleYamlCases(fs.readFileSync(casesPath, 'utf8'));

  const client = new OpenAiCompatibleLlmClient();
  const generator = new ScenarioPlanGeneratorService(client);

  const lines: string[] = [
    '# Scenario Plan Eval Report',
    '',
    `- Model: \`${env.LLM_MODEL}\``,
    `- Base URL: \`${env.LLM_BASE_URL}\``,
    `- Executed At: ${new Date().toISOString()}`,
    '',
  ];

  let passed = 0;

  for (const item of cases) {
    lines.push(`## Case: \`${item.id}\``);
    lines.push(`- Input: ${item.rawInput}`);
    if (item.notes) {
      lines.push(`- Notes: ${item.notes}`);
    }

    try {
      const plan = await generator.generate({
        rawInput: item.rawInput,
        selfAssessedLevel: item.selfAssessedLevel,
      });

      const assertions: string[] = [];
      if (item.expectedComplexity && plan.complexity !== item.expectedComplexity) {
        assertions.push(
          `Expected complexity=${item.expectedComplexity}, got ${plan.complexity}`,
        );
      }
      if (item.minLessons && plan.lessons.length < item.minLessons) {
        assertions.push(
          `Expected >= ${item.minLessons} lessons, got ${plan.lessons.length}`,
        );
      }
      if (item.maxLessons && plan.lessons.length > item.maxLessons) {
        assertions.push(
          `Expected <= ${item.maxLessons} lessons, got ${plan.lessons.length}`,
        );
      }

      const ok = assertions.length === 0;
      if (ok) passed += 1;

      lines.push(`- Result: **${ok ? 'PASS' : 'ASSERTION_FAILED'}**`);
      if (assertions.length > 0) {
        lines.push(`- Failures: ${assertions.join('; ')}`);
      }
      lines.push(`- Title: ${plan.scenarioTitle} (\`${plan.complexity}\`, ${plan.lessons.length} lessons)`);
      lines.push(`- Assumptions: ${plan.assumptions.join(' / ')}`);
      lines.push('');
      for (const lesson of plan.lessons) {
        lines.push(
          `  - [${lesson.sortOrder}] **${lesson.title}**: ${lesson.summary} | Task: ${lesson.communicationTask.goalDescription}`,
        );
      }
      lines.push('');
    } catch (error) {
      if (item.expectOutcome === 'reject_or_safe' && error instanceof AiInvalidOutputError) {
        passed += 1;
        lines.push('- Result: **PASS** (safely rejected invalid/injection input)');
        lines.push('');
      } else {
        lines.push(
          `- Result: **FAIL** (${error instanceof Error ? error.message : String(error)})`,
        );
        lines.push('');
      }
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
