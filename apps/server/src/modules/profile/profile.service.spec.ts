import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  DEFAULT_DAILY_REVIEW_LIMIT,
  ProfileService,
} from './profile.service';

describe('ProfileService', () => {
  const userId = '11111111-1111-1111-1111-111111111111';

  it('returns default dailyReviewLimit when profile does not exist yet', async () => {
    const prisma = {
      userProfile: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const service = new ProfileService(prisma);
    const profile = await service.getProfile(userId);

    expect(profile).toEqual({
      selfAssessedLevel: 'beginner',
      learningGoal: null,
      dailyReviewLimit: DEFAULT_DAILY_REVIEW_LIMIT,
    });
  });

  it('updates dailyReviewLimit within [5, 50] and rejects out-of-range values', async () => {
    const upsert = jest.fn().mockResolvedValue({
      selfAssessedLevel: 'intermediate',
      learningGoal: '海外面试',
      dailyReviewLimit: 20,
    });
    const prisma = {
      userProfile: { upsert },
    } as unknown as PrismaService;

    const service = new ProfileService(prisma);
    const updated = await service.updateProfile(userId, {
      dailyReviewLimit: 20,
    });

    expect(updated.dailyReviewLimit).toBe(20);
    expect(upsert).toHaveBeenCalledTimes(1);

    await expect(
      service.updateProfile(userId, { dailyReviewLimit: 4 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.updateProfile(userId, { dailyReviewLimit: 51 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.updateProfile(userId, { dailyReviewLimit: 12.5 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
