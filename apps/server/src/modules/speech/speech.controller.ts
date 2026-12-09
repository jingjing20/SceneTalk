import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SpeechService } from './speech.service';

@Controller('speech')
@UseGuards(JwtAuthGuard)
export class SpeechController {
  constructor(private readonly speechService: SpeechService) {}

  @Post('synthesize')
  @HttpCode(HttpStatus.OK)
  async synthesize(
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.speechService.synthesize(body);
    response.setHeader('Content-Type', result.mimeType);
    response.setHeader('Content-Length', String(result.audioBuffer.length));
    response.setHeader('Cache-Control', 'private, max-age=604800');
    response.setHeader('X-Tts-Cache', result.cache);
    response.send(result.audioBuffer);
  }
}
