import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AUDIO_UPLOAD_MULTER_LIMIT_BYTES,
  SpeechTranscriptionResponse,
  UploadedAudioFile,
} from '../../ai/speech-transcription.service';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  ReviewAttemptResponse,
  ReviewPromptResponse,
  ReviewQueueResponse,
  ReviewService,
  ReviewSummaryResponse,
} from './review.service';

@Controller('review')
@UseGuards(JwtAuthGuard)
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get('summary')
  getSummary(
    @CurrentUser() user: AuthUser,
    @Query('tzOffsetMinutes') tzOffsetMinutes?: string,
  ): Promise<ReviewSummaryResponse> {
    return this.reviewService.getReviewSummary(user.userId, tzOffsetMinutes);
  }

  @Get('queue')
  getQueue(
    @CurrentUser() user: AuthUser,
    @Query('tzOffsetMinutes') tzOffsetMinutes?: string,
  ): Promise<ReviewQueueResponse> {
    return this.reviewService.getReviewQueue(user.userId, tzOffsetMinutes);
  }

  @Post('items/:knowledgeItemId/prompt')
  @HttpCode(HttpStatus.OK)
  generatePrompt(
    @CurrentUser() user: AuthUser,
    @Param('knowledgeItemId') knowledgeItemId: string,
  ): Promise<ReviewPromptResponse> {
    return this.reviewService.generateReviewPrompt(user.userId, knowledgeItemId);
  }

  @Post('items/:knowledgeItemId/transcribe')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: { fileSize: AUDIO_UPLOAD_MULTER_LIMIT_BYTES },
    }),
  )
  transcribeAudio(
    @CurrentUser() user: AuthUser,
    @Param('knowledgeItemId') knowledgeItemId: string,
    @UploadedFile() file: UploadedAudioFile | undefined,
  ): Promise<SpeechTranscriptionResponse> {
    return this.reviewService.transcribeReviewAudio(
      user.userId,
      knowledgeItemId,
      file,
    );
  }

  @Post('items/:knowledgeItemId/attempts')
  @HttpCode(HttpStatus.CREATED)
  submitAttempt(
    @CurrentUser() user: AuthUser,
    @Param('knowledgeItemId') knowledgeItemId: string,
    @Body() body: unknown,
  ): Promise<ReviewAttemptResponse> {
    return this.reviewService.submitReviewAttempt(
      user.userId,
      knowledgeItemId,
      body,
    );
  }
}
