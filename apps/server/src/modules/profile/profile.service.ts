import { BadRequestException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../infra/prisma/prisma.service';

export const DEFAULT_DAILY_REVIEW_LIMIT = 15;
export const MIN_DAILY_REVIEW_LIMIT = 5;
export const MAX_DAILY_REVIEW_LIMIT = 50;

export const SELF_ASSESSED_LEVELS = [
  'beginner',
  'elementary',
  'intermediate',
  'advanced',
] as const;

export type SelfAssessedLevel = (typeof SELF_ASSESSED_LEVELS)[number];

const updateProfileSchema = z.object({
  selfAssessedLevel: z.enum(SELF_ASSESSED_LEVELS).optional(),
  learningGoal: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional(),
  dailyReviewLimit: z
    .number()
    .int()
    .min(MIN_DAILY_REVIEW_LIMIT)
    .max(MAX_DAILY_REVIEW_LIMIT)
    .optional(),
});

export interface ProfileResponse {
  selfAssessedLevel: SelfAssessedLevel;
  learningGoal: string | null;
  dailyReviewLimit: number;
}

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string): Promise<ProfileResponse> {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });

    const level = this.normalizeLevel(profile?.selfAssessedLevel);
    return {
      selfAssessedLevel: level,
      learningGoal: profile?.learningGoal ?? null,
      dailyReviewLimit: profile?.dailyReviewLimit ?? DEFAULT_DAILY_REVIEW_LIMIT,
    };
  }

  async updateProfile(userId: string, body: unknown): Promise<ProfileResponse> {
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const learningGoal =
      parsed.data.learningGoal === '' ? null : parsed.data.learningGoal;

    const updated = await this.prisma.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        selfAssessedLevel: parsed.data.selfAssessedLevel ?? 'beginner',
        learningGoal: learningGoal ?? null,
        dailyReviewLimit:
          parsed.data.dailyReviewLimit ?? DEFAULT_DAILY_REVIEW_LIMIT,
      },
      update: {
        ...(parsed.data.selfAssessedLevel !== undefined
          ? { selfAssessedLevel: parsed.data.selfAssessedLevel }
          : {}),
        ...(learningGoal !== undefined ? { learningGoal } : {}),
        ...(parsed.data.dailyReviewLimit !== undefined
          ? { dailyReviewLimit: parsed.data.dailyReviewLimit }
          : {}),
      },
    });

    return {
      selfAssessedLevel: this.normalizeLevel(updated.selfAssessedLevel),
      learningGoal: updated.learningGoal ?? null,
      dailyReviewLimit: updated.dailyReviewLimit,
    };
  }

  private normalizeLevel(raw?: string | null): SelfAssessedLevel {
    if (raw && (SELF_ASSESSED_LEVELS as readonly string[]).includes(raw)) {
      return raw as SelfAssessedLevel;
    }
    return 'beginner';
  }
}
