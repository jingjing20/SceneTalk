import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { startActiveObservation } from '@langfuse/tracing';
import { runInPropagatedTraceScope } from '../infra/observability/langfuse';
import {
  SttEmptyTranscriptError,
  SttProviderError,
  SttTimeoutError,
} from './ai-errors';
import { AiQuotaService } from './ai-quota.service';
import { STT_CLIENT_TOKEN, SttClient } from './stt-client.interface';

export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const AUDIO_UPLOAD_MULTER_LIMIT_BYTES = 10 * 1024 * 1024;

const ALLOWED_AUDIO_MIME_PREFIXES = [
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/webm',
  'video/mp4',
  'video/webm',
  'application/octet-stream',
];

const ALLOWED_AUDIO_EXTENSIONS = [
  '.m4a',
  '.mp4',
  '.wav',
  '.mp3',
  '.webm',
  '.aac',
];

export interface UploadedAudioFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface SpeechTranscriptionResponse {
  transcript: string;
  durationMs: number | null;
  model: string;
}

export function isSupportedAudioFile(file: UploadedAudioFile): boolean {
  const mime = file.mimetype.toLowerCase().split(';')[0]?.trim() ?? '';
  const lowerName = file.originalname.toLowerCase();
  const hasAllowedExt = ALLOWED_AUDIO_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );

  if (mime === 'application/octet-stream') {
    return hasAllowedExt;
  }

  return ALLOWED_AUDIO_MIME_PREFIXES.includes(mime) || hasAllowedExt;
}

@Injectable()
export class SpeechTranscriptionService {
  constructor(
    private readonly aiQuota: AiQuotaService,
    @Inject(STT_CLIENT_TOKEN) private readonly sttClient: SttClient,
  ) {}

  async transcribeUploadedAudio(
    file: UploadedAudioFile | undefined,
  ): Promise<SpeechTranscriptionResponse> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: '请上传有效的录音文件',
      });
    }

    if (file.size > MAX_AUDIO_BYTES || file.buffer.length > MAX_AUDIO_BYTES) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: '单段录音不能超过 5 MB',
      });
    }

    if (!isSupportedAudioFile(file)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: '不支持的音频格式，请使用 m4a/wav/mp3/webm 录音',
      });
    }

    await this.aiQuota.assertAndConsume();

    const mimeType = file.mimetype || 'audio/mp4';
    const audioBytes = file.buffer.length;

    try {
      return await runInPropagatedTraceScope(
        {
          traceName: 'transcribe-speech',
          tags: ['stt'],
          metadata: { feature: 'stt' },
        },
        () =>
          startActiveObservation(
            'transcribe-speech',
            async (span) => {
              span.update({
                input: {
                  mimeType,
                  audioBytes,
                  language: 'en',
                },
                metadata: { feature: 'stt' },
              });
              try {
                const result = await this.sttClient.transcribe({
                  audioBuffer: file.buffer,
                  filename: file.originalname || 'recording.m4a',
                  mimeType,
                  language: 'en',
                });
                const normalized: SpeechTranscriptionResponse = {
                  transcript: result.transcript,
                  durationMs: result.durationMs ?? null,
                  model: result.model,
                };
                span.update({
                  output: normalized,
                  metadata: { model: result.model },
                });
                return normalized;
              } catch (error) {
                span.update({
                  level: 'ERROR',
                  statusMessage:
                    error instanceof Error ? error.message : String(error),
                  metadata: {
                    errorType:
                      error instanceof Error ? error.name : 'UnknownError',
                  },
                });
                throw error;
              }
            },
            { asType: 'tool' },
          ),
      );
    } catch (error) {
      if (error instanceof SttEmptyTranscriptError) {
        throw new HttpException(
          {
            code: 'STT_EMPTY_TRANSCRIPT',
            message: '未识别到清晰英文语音，请重录后再试',
          },
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      if (error instanceof SttTimeoutError) {
        throw new HttpException(
          {
            code: 'STT_TIMEOUT',
            message: '语音识别超时，请直接点击重试识别',
          },
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      if (error instanceof SttProviderError) {
        throw new HttpException(
          {
            code: 'STT_PROVIDER_ERROR',
            message: '语音识别服务暂时不可用，请重试或切换文字输入',
          },
          HttpStatus.BAD_GATEWAY,
        );
      }
      throw new HttpException(
        {
          code: 'STT_PROVIDER_ERROR',
          message: '语音识别失败，请重试',
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
