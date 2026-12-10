import { BadRequestException, HttpStatus } from '@nestjs/common';
import { TtsProviderError, TtsTimeoutError } from '../../ai/ai-errors';
import { resetEnvCacheForTest } from '../../config/env';
import { SpeechService } from './speech.service';

describe('SpeechService (I7)', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-for-speech',
      SILICONFLOW_TTS_BASE_URL: 'https://siliconflow.example/v1',
      SILICONFLOW_TTS_MODEL: 'FunAudioLLM/CosyVoice2-0.5B',
      SILICONFLOW_TTS_VOICE: 'FunAudioLLM/CosyVoice2-0.5B:anna',
      SILICONFLOW_API_KEY: 'test-key',
    });
    resetEnvCacheForTest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetEnvCacheForTest();
  });

  const createDeps = () => {
    const cache = new Map<string, string>();
    const redisClient = {
      status: 'ready',
      connect: jest.fn().mockResolvedValue(undefined),
      get: jest.fn(async (key: string) => cache.get(key) ?? null),
      set: jest.fn(async (key: string, val: string) => {
        cache.set(key, val);
        return 'OK';
      }),
    };
    const redis = { getClient: () => redisClient };
    const aiQuota = {
      assertAndConsume: jest.fn().mockResolvedValue(undefined),
      assertAndConsumeTts: jest.fn().mockResolvedValue(undefined),
    };
    const ttsClient = { synthesize: jest.fn() };
    const service = new SpeechService(
      aiQuota as any,
      redis as any,
      ttsClient,
    );
    return { cache, redisClient, aiQuota, ttsClient, service };
  };

  it('rejects empty, oversize, or invalid speed inputs without consuming quota', async () => {
    const { aiQuota, ttsClient, service } = createDeps();

    await expect(service.synthesize({ text: '   ' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.synthesize({ text: 'a'.repeat(501) }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.synthesize({ text: 'Hello', speed: 'fast' }),
    ).rejects.toThrow(BadRequestException);

    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(aiQuota.assertAndConsumeTts).not.toHaveBeenCalled();
    expect(ttsClient.synthesize).not.toHaveBeenCalled();
  });

  it('caches synthesized MP3 in Redis and skips quota + upstream call on cache hit', async () => {
    const { aiQuota, ttsClient, service } = createDeps();
    const mp3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00]);
    ttsClient.synthesize.mockResolvedValueOnce({
      audioBuffer: mp3,
      mimeType: 'audio/mpeg',
    });

    const first = await service.synthesize({
      text: '  A table for two, please. ',
      speed: 'slow',
    });
    expect(first.cache).toBe('miss');
    expect(first.audioBuffer).toEqual(mp3);
    expect(ttsClient.synthesize).toHaveBeenCalledWith(
      'A table for two, please.',
      {
        voice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
        speed: 0.8,
      },
    );
    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(aiQuota.assertAndConsumeTts).toHaveBeenCalledTimes(1);

    const second = await service.synthesize({
      text: 'A table for two, please.',
      speed: 'slow',
    });
    expect(second.cache).toBe('hit');
    expect(second.audioBuffer).toEqual(mp3);
    expect(ttsClient.synthesize).toHaveBeenCalledTimes(1);
    expect(aiQuota.assertAndConsume).not.toHaveBeenCalled();
    expect(aiQuota.assertAndConsumeTts).toHaveBeenCalledTimes(1);
  });

  it('maps TTS timeout and provider errors to 504 and 502', async () => {
    const { ttsClient, service } = createDeps();

    ttsClient.synthesize.mockRejectedValueOnce(new TtsTimeoutError());
    await expect(service.synthesize({ text: 'Hello' })).rejects.toMatchObject({
      status: HttpStatus.GATEWAY_TIMEOUT,
    });

    ttsClient.synthesize.mockRejectedValueOnce(new TtsProviderError('down'));
    await expect(service.synthesize({ text: 'Hello' })).rejects.toMatchObject({
      status: HttpStatus.BAD_GATEWAY,
    });
  });
});
