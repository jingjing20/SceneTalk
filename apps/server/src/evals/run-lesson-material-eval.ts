import * as fs from 'fs';
import * as path from 'path';
import { LessonMaterialGeneratorService } from '../ai/lesson-material-generator.service';
import { computeContentWordOverlapRatio } from '../ai/lesson-material.schema';
import { OpenAiCompatibleLlmClient } from '../ai/openai-compatible-llm.client';
import { getEnv } from '../config/env';

interface MaterialEvalCase {
  id: string;
  selfAssessedLevel: string;
  scenarioTitle: string;
  scenarioRawInput: string;
  lessonTitle: string;
  lessonSummary: string;
  goalDescription: string;
  successCriteria: string;
  notes?: string;
}

function parseYamlCases(content: string): MaterialEvalCase[] {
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
      scenarioTitle: record.scenarioTitle ?? '',
      scenarioRawInput: record.scenarioRawInput ?? '',
      lessonTitle: record.lessonTitle ?? '',
      lessonSummary: record.lessonSummary ?? '',
      goalDescription: record.goalDescription ?? '',
      successCriteria: record.successCriteria ?? '',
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
  const casesPath = path.join(repoRoot, 'evals/lesson-material/cases.yaml');
  const reportPath = path.join(repoRoot, 'evals/lesson-material/latest-report.md');
  const cases = parseYamlCases(fs.readFileSync(casesPath, 'utf8'));

  const client = new OpenAiCompatibleLlmClient();
  const generator = new LessonMaterialGeneratorService(client);

  const lines: string[] = [
    '# Lesson Material Eval Report',
    '',
    `- Model: \`${env.LLM_MODEL}\``,
    `- Base URL: \`${env.LLM_BASE_URL}\``,
    `- Executed At: ${new Date().toISOString()}`,
    '',
  ];

  let passed = 0;

  for (const item of cases) {
    lines.push(`## Case: \`${item.id}\``);
    lines.push(`- Lesson: ${item.scenarioTitle} / ${item.lessonTitle}`);
    if (item.notes) {
      lines.push(`- Notes: ${item.notes}`);
    }

    try {
      const material = await generator.generate({
        selfAssessedLevel: item.selfAssessedLevel,
        scenarioTitle: item.scenarioTitle,
        scenarioRawInput: item.scenarioRawInput,
        pathAssumptions: [],
        lessonTitle: item.lessonTitle,
        lessonSummary: item.lessonSummary,
        previewExpressions: [],
        goalDescription: item.goalDescription,
        successCriteria: item.successCriteria,
      });

      const allExprs = material.groups.flatMap((g) => g.expressions);
      const speaking = allExprs.length;
      const intentsCount = material.listeningIntents.length;

      passed += 1;
      lines.push(
        `- Result: **PASS** (${speaking} speaking expressions; ${intentsCount} listeningIntents; ${material.dialogue.turns.length} dialogue turns)`,
      );
      lines.push(`- Overview: ${material.lessonOverview}`);
      lines.push('');
      for (const group of material.groups) {
        lines.push(`### ${group.title}`);
        for (const expr of group.expressions) {
          lines.push(
            `- [${expr.role}/${expr.usageSlot}] **${expr.english}** — ${expr.meaningZh} (${expr.usageNote})`,
          );
        }
      }
      lines.push('');
      lines.push(`### Listening Intents (${intentsCount})`);
      for (const intent of material.listeningIntents) {
        const std = intent.variants.find((v) => v.style === 'standard');
        lines.push(`- **${intent.meaningZh}** (${intent.usageNote})`);
        for (const v of intent.variants) {
          const overlapSuffix =
            v.style === 'paraphrase' && std
              ? ` [overlap=${Math.round(computeContentWordOverlapRatio(std.text, v.text) * 100)}%]`
              : '';
          lines.push(`  - [${v.style}]${overlapSuffix} ${v.text}`);
        }
        lines.push(`  - Distractors: ${intent.distractorsZh.join(' | ')}`);
        lines.push(
          `  - Suggested responses: ${intent.suggestedResponses.map((r) => `${r.en} (${r.zh})`).join(' / ')}`,
        );
      }
      lines.push('');
      lines.push(`### Dialogue (${material.dialogue.setting})`);
      for (const turn of material.dialogue.turns) {
        lines.push(
          `- **${turn.speaker}**${turn.isLearner ? ' (Learner)' : ''}: ${turn.english} | ${turn.chinese}`,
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
