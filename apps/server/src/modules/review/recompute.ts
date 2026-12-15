import { resolve } from 'node:path';
import { config } from 'dotenv';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { MasteryDerivationService } from './mastery-derivation.service';

export async function recompute(prisma: PrismaService, dryRun: boolean) {
  const service = new MasteryDerivationService(prisma);
  const changes: Record<string, number> = {};
  const items = await prisma.knowledgeItem.findMany({
    select: { id: true, userId: true },
  });
  let affected = 0;
  for (const item of items) {
    const result = await prisma.$transaction(
      tx => service.recomputeKnowledgeItem(tx, item.userId, item.id, dryRun),
      { isolationLevel: 'Serializable' },
    );
    if (!result?.changed) continue;
    const isNewlyScheduled =
      result.previousMasteryState === result.newMasteryState &&
      !result.previousNextReviewAt &&
      result.nextReviewAt !== null;
    const key = isNewlyScheduled
      ? `${result.previousMasteryState} -> ${result.newMasteryState} (scheduled)`
      : `${result.previousMasteryState} -> ${result.newMasteryState}`;
    changes[key] = (changes[key] ?? 0) + 1;
    affected++;
  }
  return { dryRun, total: items.length, affected, changes };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--dry-run')) {
    console.error('用法：pnpm --filter @scenetalk/server mastery:recompute [--dry-run]');
    process.exitCode = 2;
    return;
  }
  config({ path: resolve(process.cwd(), '../../.env') });
  const prisma = new PrismaService();
  try {
    console.log(await recompute(prisma, args.includes('--dry-run')));
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch(() => {
    console.error('重算未完成，请核查数据库连接和迁移状态后重试。');
    process.exitCode = 1;
  });
}
