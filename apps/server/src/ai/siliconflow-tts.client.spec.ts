import { Logger } from '@nestjs/common';
import { resetEnvCacheForTest } from '../config/env';
import { TtsProviderError, TtsTimeoutError } from './ai-errors';
import { SiliconFlowTtsClient } from './siliconflow-tts.client';

describe('SiliconFlowTtsClient', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-for-tts',
      SILICONFLOW_TTS_BASE_URL: 'https://siliconflow.example/v1/',
      SILICONFLOW_TTS_MODEL: 'FunAudioLLM/CosyVoice2-0.5B',
      SILICONFLOW_TTS_VOICE: 'FunAudioLLM/CosyVoice2-0.5B:anna',
      SILICONFLOW_API_KEY: 'test-siliconflow-tts-key',
    });
    resetEnvCacheForTest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetEnvCacheForTest();
  });

  it('sends JSON synthesis payload to SiliconFlow and returns MP3 buffer', async () => {
    const bytes = Uint8Array.from([0x49, 0x44, 0x33, 0x03]);
    const fetchStub = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(bytes, {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      }),
    );

    const result = await new SiliconFlowTtsClient().synthesize(
      'A table for two, please.',
      { speed: 0.8 },
    );

    expect(result.mimeType).toBe('audio/mpeg');
    expect(result.audioBuffer).toEqual(Buffer.from(bytes));

    const [url, options] = fetchStub.mock.calls[0]!;
    expect(url).toBe('https://siliconflow.example/v1/audio/speech');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer test-siliconflow-tts-key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      model: 'FunAudioLLM/CosyVoice2-0.5B',
      input: 'A table for two, please.',
      voice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
      response_format: 'mp3',
      speed: 0.8,
    });
  });

  it('rejects empty API key without calling fetch', async () => {
    process.env.SILICONFLOW_API_KEY = '  ';
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const fetchStub = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('Unexpected fetch'));

    await expect(
      new SiliconFlowTtsClient().synthesize('Hello world'),
    ).rejects.toBeInstanceOf(TtsProviderError);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('missing=SILICONFLOW_API_KEY'),
    );
  });

  it('maps timeout and HTTP errors cleanly without leaking API key', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const timeoutErr = new Error('Timed out');
    timeoutErr.name = 'TimeoutError';
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(timeoutErr);

    await expect(
      new SiliconFlowTtsClient().synthesize('Hello world'),
    ).rejects.toBeInstanceOf(TtsTimeoutError);

    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Invalid voice' }), { status: 400 }),
    );

    await expect(
      new SiliconFlowTtsClient().synthesize('Hello world'),
    ).rejects.toThrow('TTS provider returned HTTP 400');

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Invalid voice'),
    );
    for (const [msg] of warnSpy.mock.calls) {
      expect(String(msg)).not.toContain('test-siliconflow-tts-key');
    }
  });

  it('throws TtsProviderError when upstream returns empty audio buffer', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array(), { status: 200 }));

    await expect(
      new SiliconFlowTtsClient().synthesize('Hello world'),
    ).rejects.toBeInstanceOf(TtsProviderError);
  });
});
