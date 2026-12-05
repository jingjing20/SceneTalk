import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  getSttProviderConfig,
  OpenAiCompatibleSttClient,
} from '../ai/openai-compatible-stt.client';

interface SttVerbatimCase {
  id: string;
  spokenEn: string;
  mustPreservePattern: string;
  mustNotAutoFixTo: string;
  notes?: string;
}

function parseYamlCases(content: string): SttVerbatimCase[] {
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
      spokenEn: record.spokenEn ?? '',
      mustPreservePattern: record.mustPreservePattern ?? '',
      mustNotAutoFixTo: record.mustNotAutoFixTo ?? '',
      notes: record.notes,
    };
  });
}

function synthesizeM4aBuffer(text: string, caseId: string): Buffer {
  const tmpDir = os.tmpdir();
  const aiffPath = path.join(tmpDir, `scenetalk-stt-${caseId}-${Date.now()}.aiff`);
  const m4aPath = path.join(tmpDir, `scenetalk-stt-${caseId}-${Date.now()}.m4a`);

  try {
    execFileSync('say', ['-v', 'Samantha', '-r', '165', '-o', aiffPath, text]);
    execFileSync('afconvert', [
      '-f',
      'm4af',
      '-d',
      'aac@16000',
      '-c',
      '1',
      aiffPath,
      m4aPath,
    ]);
    return fs.readFileSync(m4aPath);
  } finally {
    if (fs.existsSync(aiffPath)) fs.unlinkSync(aiffPath);
    if (fs.existsSync(m4aPath)) fs.unlinkSync(m4aPath);
  }
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function main(): Promise<void> {
  const config = getSttProviderConfig();
  if (!config.apiKey) {
    console.error(`${config.apiKeyVariable} is empty. Configure it before running STT verbatim eval.`);
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '../../../..');
  const casesPath = path.join(repoRoot, 'evals/stt-verbatim/cases.yaml');
  const reportPath = path.join(repoRoot, 'evals/stt-verbatim/latest-report.md');
  const cases = parseYamlCases(fs.readFileSync(casesPath, 'utf8'));
  const audioDir = process.env.STT_VERBATIM_AUDIO_DIR;

  const client = new OpenAiCompatibleSttClient();
  const lines: string[] = [
    '# STT Verbatim Anti-Auto-Correction Report',
    '',
    `- Provider: \`${config.provider}\``,
    `- Model: \`${config.model}\``,
    `- Base URL: \`${config.baseUrl}\``,
    `- Executed At: ${new Date().toISOString()}`,
    '',
  ];

  let passed = 0;

  for (const item of cases) {
    lines.push(`## Case: \`${item.id}\``);
    lines.push(`- Spoken Input: \`${item.spokenEn}\``);
    if (item.notes) {
      lines.push(`- Notes: ${item.notes}`);
    }

    try {
      const audioBuffer = audioDir
        ? fs.readFileSync(path.join(audioDir, `${item.id}.m4a`))
        : synthesizeM4aBuffer(item.spokenEn, item.id);
      const started = Date.now();
      const result = await client.transcribe({
        audioBuffer,
        filename: `${item.id}.m4a`,
        mimeType: 'audio/mp4',
        language: 'en',
      });
      const latencyMs = Date.now() - started;

      const normalized = normalizeForMatch(result.transcript);
      const preserveTarget = normalizeForMatch(item.mustPreservePattern);
      const forbiddenFix = normalizeForMatch(item.mustNotAutoFixTo);

      const failures: string[] = [];
      if (!normalized.includes(preserveTarget)) {
        failures.push(`Missing verbatim error pattern "${item.mustPreservePattern}"`);
      }
      if (forbiddenFix && normalized.includes(forbiddenFix)) {
        failures.push(`Auto-corrected into "${item.mustNotAutoFixTo}"`);
      }

      const ok = failures.length === 0;
      if (ok) passed += 1;

      const durationText =
        result.durationMs != null ? `${result.durationMs}ms` : 'n/a';
      lines.push(`- Transcript: \`${result.transcript}\``);
      lines.push(`- Audio Duration: ${durationText}, Latency: ${latencyMs}ms`);
      lines.push(`- Result: **${ok ? 'PASS' : 'AUTO_CORRECTED_OR_MISMATCH'}**`);
      if (failures.length > 0) {
        lines.push(`- Failures: ${failures.join('; ')}`);
      }
      lines.push('');
    } catch (error) {
      lines.push(
        `- Result: **ERROR** (${error instanceof Error ? error.message : String(error)})`,
      );
      lines.push('');
    }
  }

  const ratio = cases.length > 0 ? passed / cases.length : 0;
  lines.unshift(
    `Summary: **${passed}/${cases.length} preserved (${Math.round(ratio * 100)}%, gate >= 80%)**\n`,
  );
  fs.writeFileSync(reportPath, lines.join('\n'), 'utf8');
  console.log(
    `STT verbatim eval complete: ${passed}/${cases.length} preserved (${Math.round(ratio * 100)}%). Report: ${reportPath}`,
  );

  if (ratio < 0.8) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
