import { Logger } from '@nestjs/common';
import { resetEnvCacheForTest } from '../config/env';
import { SttEmptyTranscriptError, SttProviderError } from './ai-errors';
import { OpenAiCompatibleSttClient } from './openai-compatible-stt.client';

const audio = {
  audioBuffer: Buffer.from('test-audio'),
  filename: 'recording.m4a',
  mimeType: 'audio/mp4',
};

describe('OpenAiCompatibleSttClient', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-for-stt',
      STT_BASE_URL: 'https://groq.example/openai/v1/',
      STT_API_KEY: 'test-groq-key',
      STT_MODEL: 'whisper-large-v3',
      SILICONFLOW_STT_BASE_URL: 'https://siliconflow.example/v1/',
      SILICONFLOW_API_KEY: 'test-siliconflow-key',
      SILICONFLOW_STT_MODEL: 'FunAudioLLM/SenseVoiceSmall',
    });
    delete process.env.STT_PROVIDER;
    resetEnvCacheForTest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetEnvCacheForTest();
  });

  it('uses the existing Groq request and duration mapping by default', async () => {
    const fetchStub = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      Response.json({ text: ' I am stay here. ', duration: 2.5 }),
    );

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).resolves.toEqual({
      transcript: 'I am stay here.', durationMs: 2500, model: 'whisper-large-v3',
    });

    const [url, options] = fetchStub.mock.calls[0]!;
    expect(url).toBe('https://groq.example/openai/v1/audio/transcriptions');
    expect(options?.headers).toEqual({ Authorization: 'Bearer test-groq-key' });
    const body = options?.body as FormData;
    expect(body.get('model')).toBe('whisper-large-v3');
    expect(body.get('language')).toBe('en');
    expect(body.get('temperature')).toBe('0');
    expect(body.get('response_format')).toBe('verbose_json');
    expect(body.get('prompt')).toMatch(/without correcting errors/);
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it('uses the SiliconFlow key and sends only file and model when selected', async () => {
    process.env.STT_PROVIDER = 'siliconflow';
    const fetchStub = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      Response.json({ text: ' I very like this job. ' }),
    );

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).resolves.toEqual({
      transcript: 'I very like this job.', model: 'FunAudioLLM/SenseVoiceSmall',
    });

    const [url, options] = fetchStub.mock.calls[0]!;
    expect(url).toBe('https://siliconflow.example/v1/audio/transcriptions');
    expect(options?.headers).toEqual({ Authorization: 'Bearer test-siliconflow-key' });
    const body = options?.body as FormData;
    expect(Array.from(body.keys()).sort()).toEqual(['file', 'model']);
    expect(body.get('file')).toMatchObject({ name: audio.filename, type: audio.mimeType });
    expect(body.get('model')).toBe('FunAudioLLM/SenseVoiceSmall');
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing selected key without using the configured Groq key', async () => {
    process.env.STT_PROVIDER = 'siliconflow';
    process.env.SILICONFLOW_API_KEY = '';
    const fetchStub = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected fetch'));

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).rejects.toBeInstanceOf(
      SttProviderError,
    );
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('retries a transient provider error once on the same provider', async () => {
    process.env.STT_PROVIDER = 'siliconflow';
    const fetchStub = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ text: '   ' }));

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).rejects.toBeInstanceOf(
      SttEmptyTranscriptError,
    );
    expect(fetchStub.mock.calls.map(([url]) => url)).toEqual([
      'https://siliconflow.example/v1/audio/transcriptions',
      'https://siliconflow.example/v1/audio/transcriptions',
    ]);
  });

  it('rejects a whitespace-only Groq key without calling fetch', async () => {
    process.env.STT_API_KEY = '   ';
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const fetchStub = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected fetch'));

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).rejects.toBeInstanceOf(
      SttProviderError,
    );
    expect(fetchStub).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('missing=STT_API_KEY'));
  });

  it('logs sanitized provider error details without leaking the API key', async () => {
    process.env.STT_PROVIDER = 'siliconflow';
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 20015, message: 'Invalid audio format' }), {
        status: 400,
      }),
    );

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).rejects.toThrow(
      'STT provider returned HTTP 400',
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('provider=siliconflow'),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('status=400'),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Invalid audio format'),
    );
    expect(warnSpy.mock.calls[0]?.[0]).not.toContain('test-siliconflow-key');
  });

  it('rejects an invalid provider name without trying either endpoint', async () => {
    process.env.STT_PROVIDER = 'invalid';
    const fetchStub = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected fetch'));

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).rejects.toThrow('STT_PROVIDER');
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
