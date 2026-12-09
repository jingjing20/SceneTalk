import { BadRequestException, HttpStatus } from '@nestjs/common';
import {
  SttEmptyTranscriptError,
  SttProviderError,
  SttTimeoutError,
} from './ai-errors';
import {
  MAX_AUDIO_BYTES,
  SpeechTranscriptionService,
} from './speech-transcription.service';

describe('SpeechTranscriptionService', () => {
  const createDeps = () => {
    const aiQuota = { assertAndConsume: jest.fn().mockResolvedValue(undefined) };
    const sttClient = { transcribe: jest.fn() };
    const service = new SpeechTranscriptionService(aiQuota as any, sttClient);
    return { aiQuota, sttClient, service };
  };

  it('rejects missing, oversize, and unsupported audio files without consuming quota', async () => {
    const { aiQuota, sttClient, service } = createDeps();

    await expect(service.transcribeUploadedAudio(undefined)).rejects.toThrow(
      BadRequestException,
    );

    await expect(
      service.transcribeUploadedAudio({
        buffer: Buffer.alloc(16),
        originalname: 'huge.m4a',
        mimetype: 'audio/mp4',
        size: MAX_AUDIO_BYTES + 1,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.transcribeUploadedAudio({
        buffer: Buffer.from('not-audio'),
        originalname: 'notes.txt',
        mimetype: 'text/plain',
        size: 9,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(sttClient.transcribe).not.toHaveBeenCalled();
  });

  it('transcribes valid audio and returns normalized payload', async () => {
    const { aiQuota, sttClient, service } = createDeps();
    sttClient.transcribe.mockResolvedValue({
      transcript: 'A table for two, please.',
      durationMs: 1850,
      model: 'FunAudioLLM/SenseVoiceSmall',
    });

    const result = await service.transcribeUploadedAudio({
      buffer: Buffer.from('fake-m4a'),
      originalname: 'clip.m4a',
      mimetype: 'audio/mp4',
      size: 8,
    });

    expect(aiQuota.assertAndConsume).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      transcript: 'A table for two, please.',
      durationMs: 1850,
      model: 'FunAudioLLM/SenseVoiceSmall',
    });
  });

  it('maps STT empty transcript, timeout, and provider errors to stable HTTP codes', async () => {
    const { sttClient, service } = createDeps();
    const validFile = {
      buffer: Buffer.from('fake-m4a'),
      originalname: 'clip.m4a',
      mimetype: 'audio/mp4',
      size: 8,
    };

    sttClient.transcribe.mockRejectedValueOnce(new SttEmptyTranscriptError());
    await expect(
      service.transcribeUploadedAudio(validFile),
    ).rejects.toMatchObject({ status: HttpStatus.UNPROCESSABLE_ENTITY });

    sttClient.transcribe.mockRejectedValueOnce(new SttTimeoutError());
    await expect(
      service.transcribeUploadedAudio(validFile),
    ).rejects.toMatchObject({ status: HttpStatus.GATEWAY_TIMEOUT });

    sttClient.transcribe.mockRejectedValueOnce(new SttProviderError('down'));
    await expect(
      service.transcribeUploadedAudio(validFile),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });
  });
});
