import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  LessonPracticeResponse,
  PracticeAttemptResult,
  PracticeService,
} from './practice.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class PracticeController {
  constructor(private readonly practiceService: PracticeService) {}

  @Get('lessons/:lessonId/practice')
  getLessonPractice(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
  ): Promise<LessonPracticeResponse> {
    return this.practiceService.getLessonPractice(user.userId, lessonId);
  }

  @Post('lessons/:lessonId/practice/generate')
  async generatePracticeSet(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.practiceService.generatePracticeSet(
      user.userId,
      lessonId,
      body,
    );
    response.status(
      result.alreadyReady ? HttpStatus.OK : HttpStatus.ACCEPTED,
    );
    return {
      practiceSetId: result.practiceSetId,
      version: result.version,
      status: result.status,
    };
  }

  @Post('practice-items/:itemId/attempts')
  @HttpCode(HttpStatus.CREATED)
  submitAttempt(
    @CurrentUser() user: AuthUser,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ): Promise<PracticeAttemptResult> {
    return this.practiceService.submitAttempt(user.userId, itemId, body);
  }
}
