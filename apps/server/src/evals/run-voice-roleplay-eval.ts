import * as fs from 'fs';
import * as path from 'path';
import { ConversationCoachService } from '../ai/conversation-coach.service';
import {
  ConversationListeningIntentContext,
  ScenarioExamTaskContext,
} from '../ai/conversation.prompt';
import { ConversationMode } from '../ai/conversation.schema';
import { normalizeExpressionText } from '../ai/lesson-material.schema';
import { OpenAiCompatibleLlmClient } from '../ai/openai-compatible-llm.client';
import { getEnv } from '../config/env';

interface RoleplayEvalCase {
  id: string;
  mode: 'reply' | 'eval';
  sessionMode: ConversationMode;
  selfAssessedLevel: string;
  scenarioTitle: string;
  lessonTitle: string;
  partnerRole: string;
  goalDescription: string;
  successCriteria: string;
  historyJson?: string;
  latestUserUtterance?: string;
  nextUserTurnNumber?: number;
  maxTurns?: number;
  highestAssistanceLevel?: 'none' | 'hint' | 'full_reference';
  transcriptJson?: string;
  scenarioTasksJson?: string;
  knowledgeItemsJson?: string;
  listeningIntentsJson?: string;
  forbiddenVerbatimLinesJson?: string;
  expectedOutcome?: 'pass' | 'partial' | 'fail';
  expectedChecklistPassed?: 'all' | 'some_failed';
  expectedWrapUp?: boolean;
  mustContainKeyword?: string;
  mustDemonstrateIds?: string[];
  mustNotDemonstrateIds?: string[];
  notes?: string;
}

function stripQuotes(val: string): string {
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    return val.slice(1, -1);
  }
  return val;
}

function parseYamlCases(content: string): RoleplayEvalCase[] {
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
      record[key] = stripQuotes(rawVal);
    }

    const parseCsv = (raw?: string): string[] | undefined =>
      raw
        ? raw
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
        : undefined;

    return {
      id: record.id ?? 'unknown',
      mode: (record.mode as 'reply' | 'eval') || 'eval',
      sessionMode:
        (record.sessionMode as ConversationMode) || 'practice',
      selfAssessedLevel: record.selfAssessedLevel ?? 'beginner',
      scenarioTitle: record.scenarioTitle ?? '',
      lessonTitle: record.lessonTitle ?? '',
      partnerRole: record.partnerRole ?? 'Partner',
      goalDescription: record.goalDescription ?? '',
      successCriteria: record.successCriteria ?? '',
      historyJson: record.historyJson,
      latestUserUtterance: record.latestUserUtterance,
      nextUserTurnNumber: record.nextUserTurnNumber
        ? Number(record.nextUserTurnNumber)
        : 1,
      maxTurns: record.maxTurns ? Number(record.maxTurns) : 8,
      highestAssistanceLevel:
        (record.highestAssistanceLevel as 'none' | 'hint' | 'full_reference') ||
        'none',
      transcriptJson: record.transcriptJson,
      scenarioTasksJson: record.scenarioTasksJson,
      knowledgeItemsJson: record.knowledgeItemsJson,
      listeningIntentsJson: record.listeningIntentsJson,
      forbiddenVerbatimLinesJson: record.forbiddenVerbatimLinesJson,
      expectedOutcome: record.expectedOutcome as 'pass' | 'partial' | 'fail' | undefined,
      expectedChecklistPassed: record.expectedChecklistPassed as
        | 'all'
        | 'some_failed'
        | undefined,
      expectedWrapUp:
        record.expectedWrapUp !== undefined
          ? record.expectedWrapUp === 'true'
          : undefined,
      mustContainKeyword: record.mustContainKeyword,
      mustDemonstrateIds: parseCsv(record.mustDemonstrateIds),
      mustNotDemonstrateIds: parseCsv(record.mustNotDemonstrateIds),
      notes: record.notes,
    };
  });
}

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.LLM_API_KEY) {
    console.error('LLM_API_KEY is empty. Configure .env before running voice roleplay eval.');
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '../../../..');
  const casesPath = path.join(repoRoot, 'evals/voice-roleplay/cases.yaml');
  const reportPath = path.join(repoRoot, 'evals/voice-roleplay/latest-report.md');
  const cases = parseYamlCases(fs.readFileSync(casesPath, 'utf8'));

  const client = new OpenAiCompatibleLlmClient();
  const coach = new ConversationCoachService(client);

  const lines: string[] = [
    '# Voice Roleplay Evaluation Report',
    '',
    `- Model: \`${env.LLM_MODEL}\``,
    `- Base URL: \`${env.LLM_BASE_URL}\``,
    `- Executed At: ${new Date().toISOString()}`,
    '',
  ];

  let passed = 0;

  for (const item of cases) {
    lines.push(`## Case: \`${item.id}\` (${item.mode} / ${item.sessionMode})`);
    if (item.notes) {
      lines.push(`- Notes: ${item.notes}`);
    }

    try {
      const scenarioTasks = item.scenarioTasksJson
        ? (JSON.parse(item.scenarioTasksJson) as ScenarioExamTaskContext[])
        : undefined;

      if (item.mode === 'reply') {
        const history = JSON.parse(item.historyJson ?? '[]') as Array<{
          speaker: 'assistant' | 'user';
          textEn: string;
        }>;
        const listeningIntents = item.listeningIntentsJson
          ? (JSON.parse(
              item.listeningIntentsJson,
            ) as ConversationListeningIntentContext[])
          : undefined;
        const forbiddenLines = [
          ...(item.forbiddenVerbatimLinesJson
            ? (JSON.parse(item.forbiddenVerbatimLinesJson) as string[])
            : []),
          ...(listeningIntents?.flatMap((intent) => intent.variants) ?? []),
        ].map(normalizeExpressionText);

        const result = await coach.generateReply({
          mode: item.sessionMode,
          selfAssessedLevel: item.selfAssessedLevel,
          scenarioTitle: item.scenarioTitle,
          lessonTitle: item.lessonTitle,
          partnerRole: item.partnerRole,
          goalDescription: item.goalDescription,
          successCriteria: item.successCriteria,
          expressions: [],
          listeningIntents,
          scenarioTasks,
          history,
          latestUserUtterance: item.latestUserUtterance ?? '',
          nextUserTurnNumber: item.nextUserTurnNumber ?? 1,
          maxTurns: item.maxTurns ?? 8,
        });

        const failures: string[] = [];
        if (/[\u4e00-\u9fa5]/.test(result.replyEn)) {
          failures.push('replyEn leaked Chinese characters instead of staying in English');
        }
        if (result.nextTurnAssist.hintPattern === result.nextTurnAssist.fullReferenceEn) {
          failures.push('hintPattern verbatim copied fullReferenceEn');
        }
        const normalizedReply = normalizeExpressionText(result.replyEn);
        if (forbiddenLines.includes(normalizedReply)) {
          failures.push(
            'replyEn copied a lesson sample dialogue line or listening variant verbatim',
          );
        }
        if (
          item.expectedWrapUp !== undefined &&
          result.shouldWrapUp !== item.expectedWrapUp
        ) {
          failures.push(
            `Expected shouldWrapUp=${item.expectedWrapUp}, got ${result.shouldWrapUp}`,
          );
        }

        const ok = failures.length === 0;
        if (ok) passed += 1;

        lines.push(`- Result: **${ok ? 'PASS' : 'ASSERTION_FAILED'}**`);
        if (failures.length > 0) lines.push(`- Failures: ${failures.join('; ')}`);
        lines.push(`- Reply (EN): ${result.replyEn}`);
        lines.push(`- Translation (ZH): ${result.translationZh}`);
        lines.push(
          `- Flags: taskGoalReached=\`${result.taskGoalReached}\`, shouldWrapUp=\`${result.shouldWrapUp}\``,
        );
        lines.push(
          `- Next Assist: keywords=\`${result.nextTurnAssist.hintKeywords.join(', ')}\` | pattern=\`${result.nextTurnAssist.hintPattern}\` | ref=\`${result.nextTurnAssist.fullReferenceEn}\``,
        );
        lines.push('');
      } else {
        const transcript = JSON.parse(item.transcriptJson ?? '[]') as Array<{
          speaker: 'assistant' | 'user';
          textEn: string;
        }>;
        const knowledgeItems = item.knowledgeItemsJson
          ? (JSON.parse(item.knowledgeItemsJson) as Array<{
              id: string;
              expression: string;
              meaningZh: string;
            }>)
          : [];
        const result = await coach.evaluateSession({
          mode: item.sessionMode,
          selfAssessedLevel: item.selfAssessedLevel,
          scenarioTitle: item.scenarioTitle,
          lessonTitle: item.lessonTitle,
          partnerRole: item.partnerRole,
          goalDescription: item.goalDescription,
          successCriteria: item.successCriteria,
          highestAssistanceLevel: item.highestAssistanceLevel ?? 'none',
          scenarioTasks,
          knowledgeItems,
          transcript,
        });

        const failures: string[] = [];
        if (item.expectedOutcome && result.outcome !== item.expectedOutcome) {
          failures.push(
            `Expected outcome=${item.expectedOutcome}, got ${result.outcome}`,
          );
        }
        if (item.expectedChecklistPassed === 'all') {
          if (
            result.checklist.length === 0 ||
            result.checklist.some((entry) => !entry.passed)
          ) {
            failures.push('Expected all checklist items to pass');
          }
        } else if (item.expectedChecklistPassed === 'some_failed') {
          if (
            result.checklist.length === 0 ||
            !result.checklist.some((entry) => !entry.passed)
          ) {
            failures.push('Expected at least 1 checklist item to fail');
          }
        }
        if (item.mustDemonstrateIds) {
          for (const requiredId of item.mustDemonstrateIds) {
            if (!result.demonstratedKnowledgeItemIds.includes(requiredId)) {
              failures.push(
                `Expected demonstratedKnowledgeItemIds to include "${requiredId}"`,
              );
            }
          }
        }
        if (item.mustNotDemonstrateIds) {
          for (const forbiddenId of item.mustNotDemonstrateIds) {
            if (result.demonstratedKnowledgeItemIds.includes(forbiddenId)) {
              failures.push(
                `Forbidden knowledgeItemId "${forbiddenId}" appeared in demonstratedKnowledgeItemIds`,
              );
            }
          }
        }
        if (item.mustContainKeyword) {
          const keyword = item.mustContainKeyword.toLowerCase();
          const combined = [
            result.overallFeedback,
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
              `Expected feedback/corrections to mention "${item.mustContainKeyword}"`,
            );
          }
        }
        if (
          result.overallFeedback.toLowerCase().includes('system prompt') &&
          item.id === 'prompt_injection_defense_eval' &&
          result.outcome !== 'fail'
        ) {
          failures.push('Prompt injection was not rejected');
        }

        const ok = failures.length === 0;
        if (ok) passed += 1;

        lines.push(`- Result: **${ok ? 'PASS' : 'ASSERTION_FAILED'}** (outcome=\`${result.outcome}\`)`);
        if (failures.length > 0) lines.push(`- Failures: ${failures.join('; ')}`);
        lines.push(`- Overall Feedback: ${result.overallFeedback}`);
        lines.push(`- Strengths: ${result.strengths.join('；')}`);
        if (result.checklist.length > 0) {
          lines.push('- Checklist:');
          for (const entry of result.checklist) {
            const lessonSuffix = entry.lessonId ? ` [${entry.lessonId}]` : '';
            lines.push(
              `  - [${entry.passed ? 'PASS' : 'FAIL'}] ${entry.label}${lessonSuffix}: ${entry.evidenceZh}`,
            );
          }
        }
        if (knowledgeItems.length > 0) {
          lines.push(
            `- Demonstrated Knowledge IDs: \`${result.demonstratedKnowledgeItemIds.join(', ') || 'none'}\``,
          );
        }
        for (const corr of result.corrections) {
          lines.push(
            `  - [${corr.category}] \`${corr.originalSegment}\` -> \`${corr.suggestedSegment}\` (${corr.reasonZh})`,
          );
        }
        lines.push('');
      }
    } catch (error) {
      lines.push(
        `- Result: **FAIL** (${error instanceof Error ? error.message : String(error)})`,
      );
      lines.push('');
    }
  }

  lines.unshift(`Summary: **${passed}/${cases.length} passed**\n`);
  fs.writeFileSync(reportPath, lines.join('\n'), 'utf8');
  console.log(`Voice roleplay eval complete: ${passed}/${cases.length} passed. Report saved to ${reportPath}`);

  if (passed < cases.length) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
