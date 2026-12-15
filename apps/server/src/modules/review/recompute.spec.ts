import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { recompute } from './recompute';

it('rejects invalid CLI flags with usage before accessing a database', () => {
  const result = spawnSync(process.execPath, [
    '--require', 'tsx/cjs', join(__dirname, 'recompute.ts'), '--invalid',
  ], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: 'invalid' } });
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('mastery:recompute [--dry-run]');
  expect(result.stderr).not.toContain('数据库');
});

it('previews legacy downgrades without writes and only applies each change once', async () => {
  const item = {
    id: 'item', userId: 'owner', masteryState: 'retained',
    lastReviewedAt: null, nextReviewAt: null, _count: { lessonLinks: 1 },
  };
  const legacy = {
    id: 'event', sourceType: 'review', outcome: 'pass', assistanceLevel: 'none',
    targetDemonstrated: null, reviewMode: null, feedbackJson: {}, createdAt: new Date(0),
  };
  const tx = {
    knowledgeItem: {
      findFirst: jest.fn().mockResolvedValue(item),
      update: jest.fn(({data}: {data: object}) => Object.assign(item, data)),
    },
    evidenceRecord: {findMany: jest.fn().mockResolvedValue([legacy])},
    errorRecord: {findMany: jest.fn().mockResolvedValue([])},
  };
  const db = {
    knowledgeItem: {findMany: jest.fn().mockResolvedValue([item])},
    $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
  } as unknown as PrismaService;

  expect(await recompute(db, true)).toMatchObject({
    affected: 1, changes: {'retained -> assisted': 1},
  });
  expect(tx.knowledgeItem.update).not.toHaveBeenCalled();
  expect((await recompute(db, false)).affected).toBe(1);
  expect(item.masteryState).toBe('assisted');
  expect(legacy).toMatchObject({targetDemonstrated: null, reviewMode: null});
  expect((await recompute(db, false)).affected).toBe(0);
  expect(tx.knowledgeItem.update).toHaveBeenCalledTimes(1);
});

it('schedules exposed items from completed lessons on dry-run and idempotent recompute', async () => {
  const completedAt = new Date('2026-12-10T08:00:00.000Z');
  const materialCreatedAt = new Date('2026-12-10T07:00:00.000Z');
  const item = {
    id: 'exposed-item', userId: 'owner', masteryState: 'exposed',
    lastReviewedAt: null, nextReviewAt: null as Date | null, _count: { lessonLinks: 1 },
  };
  const tx = {
    knowledgeItem: {
      findFirst: jest.fn().mockResolvedValue(item),
      update: jest.fn(({ data }: { data: object }) => Object.assign(item, data)),
    },
    evidenceRecord: { findMany: jest.fn().mockResolvedValue([]) },
    errorRecord: { findMany: jest.fn().mockResolvedValue([]) },
    lessonKnowledgeItem: {
      findMany: jest.fn().mockResolvedValue([
        {
          material: { createdAt: materialCreatedAt },
          lesson: { progress: [{ completedAt }] },
        },
      ]),
    },
  };
  const db = {
    knowledgeItem: { findMany: jest.fn().mockResolvedValue([item]) },
    $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
  } as unknown as PrismaService;

  expect(await recompute(db, true)).toMatchObject({
    affected: 1, changes: { 'exposed -> exposed (scheduled)': 1 },
  });
  expect(tx.knowledgeItem.update).not.toHaveBeenCalled();

  expect(await recompute(db, false)).toMatchObject({
    affected: 1, changes: { 'exposed -> exposed (scheduled)': 1 },
  });
  expect(item.masteryState).toBe('exposed');
  expect(item.nextReviewAt).toEqual(new Date('2026-12-11T08:00:00.000Z'));

  expect((await recompute(db, false)).affected).toBe(0);
  expect(tx.knowledgeItem.update).toHaveBeenCalledTimes(1);
});
