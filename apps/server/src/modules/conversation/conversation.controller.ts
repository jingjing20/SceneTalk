import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UploadedAudioFile } from './conversation.dto';
import {
  ConversationService,
  FinishConversationResponse,
  LatestConversationResponse,
  LatestScenarioExamResponse,
  SubmitTurnResponse,
  TranscribeAudioResponse,
} from './conversation.service';

const MULTER_SAFETY_LIMIT_BYTES = 10 * 1024 * 1024;

@Controller()
@UseGuards(JwtAuthGuard)
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Get('lessons/:lessonId/conversations/latest')
  getLatestConversation(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Query('mode') mode?: string,
  ): Promise<LatestConversationResponse> {
    return this.conversationService.getLatestConversation(
      user.userId,
      lessonId,
      mode,
    );
  }

  @Post('lessons/:lessonId/conversations')
  async startConversation(
    @CurrentUser() user: AuthUser,
    @Param('lessonId') lessonId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.conversationService.startConversation(
      user.userId,
      lessonId,
      body,
    );
    response.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.session;
  }

  @Get('scenarios/:scenarioId/exam/latest')
  getLatestScenarioExam(
    @CurrentUser() user: AuthUser,
    @Param('scenarioId') scenarioId: string,
  ): Promise<LatestScenarioExamResponse> {
    return this.conversationService.getLatestScenarioExam(
      user.userId,
      scenarioId,
    );
  }

  @Post('scenarios/:scenarioId/exam')
  async startScenarioExam(
    @CurrentUser() user: AuthUser,
    @Param('scenarioId') scenarioId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.conversationService.startScenarioExam(
      user.userId,
      scenarioId,
      body,
    );
    response.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.session;
  }

  @Post('conversations/:sessionId/transcribe')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: { fileSize: MULTER_SAFETY_LIMIT_BYTES },
    }),
  )
  transcribeAudio(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @UploadedFile() file: UploadedAudioFile | undefined,
  ): Promise<TranscribeAudioResponse> {
    return this.conversationService.transcribeAudio(
      user.userId,
      sessionId,
      file,
    );
  }

  @Post('conversations/:sessionId/turns')
  @HttpCode(HttpStatus.CREATED)
  submitTurn(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @Body() body: unknown,
  ): Promise<SubmitTurnResponse> {
    return this.conversationService.submitTurn(user.userId, sessionId, body);
  }

  @Post('conversations/:sessionId/finish')
  @HttpCode(HttpStatus.OK)
  finishConversation(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @Body() body: unknown,
  ): Promise<FinishConversationResponse> {
    return this.conversationService.finishConversation(
      user.userId,
      sessionId,
      body,
    );
  }
}
