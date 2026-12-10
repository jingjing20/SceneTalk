import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import {
  AUDIO_UPLOAD_MULTER_LIMIT_BYTES,
  UploadedAudioFile,
} from '../../ai/speech-transcription.service';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  LearningService,
  LessonMaterialResponse,
  LessonProgressDto,
  ListeningCheckResponse,
  ShadowingCheckResponse,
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

  @Post(':lessonId/listening-checks')
  async submitListeningCheck(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ListeningCheckResponse> {
    const result = await this.learningService.submitListeningCheck(
      user.userId,
      lessonId,
      body,
    );
    response.status(result.alreadyExists ? HttpStatus.OK : HttpStatus.CREATED);
    return result.data;
  }

  @Post(':lessonId/shadowing/check')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: { fileSize: AUDIO_UPLOAD_MULTER_LIMIT_BYTES },
    }),
  )
  checkShadowing(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Body() body: unknown,
    @UploadedFile() file: UploadedAudioFile | undefined,
  ): Promise<ShadowingCheckResponse> {
    return this.learningService.checkShadowing(
      user.userId,
      lessonId,
      body,
      file,
    );
  }
}
