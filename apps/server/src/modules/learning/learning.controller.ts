import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  LearningService,
  LessonMaterialResponse,
  LessonProgressDto,
} from './learning.service';

@Controller('lessons')
@UseGuards(JwtAuthGuard)
export class LearningController {
  constructor(private readonly learningService: LearningService) {}

  @Get(':lessonId/material')
  getLessonMaterial(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
  ): Promise<LessonMaterialResponse> {
    return this.learningService.getLessonMaterial(user.userId, lessonId);
  }

  @Post(':lessonId/material/generate')
  async generateMaterial(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.learningService.generateMaterial(
      user.userId,
      lessonId,
      body,
    );
    response.status(
      result.alreadyReady ? HttpStatus.OK : HttpStatus.ACCEPTED,
    );
    return {
      materialId: result.materialId,
      version: result.version,
      status: result.status,
    };
  }

  @Patch(':lessonId/progress')
  updateProgress(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Body() body: unknown,
  ): Promise<LessonProgressDto> {
    return this.learningService.updateProgress(user.userId, lessonId, body);
  }
}
