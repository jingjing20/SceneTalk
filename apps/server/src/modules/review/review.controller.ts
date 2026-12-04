import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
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
  getSummary(@CurrentUser() user: AuthUser): Promise<ReviewSummaryResponse> {
    return this.reviewService.getReviewSummary(user.userId);
  }

  @Get('queue')
  getQueue(@CurrentUser() user: AuthUser): Promise<ReviewQueueResponse> {
    return this.reviewService.getReviewQueue(user.userId);
  }

  @Post('items/:knowledgeItemId/prompt')
  @HttpCode(HttpStatus.OK)
  generatePrompt(
    @CurrentUser() user: AuthUser,
    @Param('knowledgeItemId') knowledgeItemId: string,
  ): Promise<ReviewPromptResponse> {
    return this.reviewService.generateReviewPrompt(user.userId, knowledgeItemId);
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
