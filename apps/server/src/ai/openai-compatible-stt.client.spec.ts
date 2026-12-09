import { Logger } from '@nestjs/common';
import { resetEnvCacheForTest } from '../config/env';
import { SttEmptyTranscriptError, SttProviderError } from './ai-errors';
import { OpenAiCompatibleSttClient } from './openai-compatible-stt.client';

const audio = {
  audioBuffer: Buffer.from('test-audio'),
  filename: 'recording.m4a',
  mimeType: 'audio/mp4',
};

describe('OpenAiCompatibleSttClient (SiliconFlow)', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-for-stt',
      SILICONFLOW_STT_BASE_URL: 'https://siliconflow.example/v1/',
      SILICONFLOW_API_KEY: 'test-siliconflow-key',
      SILICONFLOW_STT_MODEL: 'FunAudioLLM/SenseVoiceSmall',
    });
    resetEnvCacheForTest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetEnvCacheForTest();
  });

  it('sends file and model to SiliconFlow and returns trimmed transcript', async () => {
    const fetchStub = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      Response.json({ text: ' I very like this job. ' }),
    );

    await expect(new OpenAiCompatibleSttClient().transcribe(audio)).resolves.toEqual({
      transcript: 'I very like this job.',
      model: 'FunAudioLLM/SenseVoiceSmall',
    });

    const [url, options] = fetchStub.mock.calls[0]!;
    expect(url).toBe('https://siliconflow.example/v1/audio/transcriptions');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer test-siliconflow-key',
    });
    const body = options?.body as FormData;
    expect(Array.from(body.keys()).sort()).toEqual(['file', 'model']);
    expect(body.get('file')).toMatchObject({
      name: audio.filename,
      type: audio.mimeType,
    });
    expect(body.get('model')).toBe('FunAudioLLM/SenseVoiceSmall');
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing or whitespace-only API key without calling fetch', async () => {
    process.env.SILICONFLOW_API_KEY = '   ';
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const fetchStub = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('Unexpected fetch'));

    await expect(
      new OpenAiCompatibleSttClient().transcribe(audio),
    ).rejects.toBeInstanceOf(SttProviderError);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('missing=SILICONFLOW_API_KEY'),
    );
  });

  it('retries a transient 5xx error once and throws SttEmptyTranscriptError on blank text', async () => {
    const fetchStub = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ text: '   ' }));

    await expect(
      new OpenAiCompatibleSttClient().transcribe(audio),
    ).rejects.toBeInstanceOf(SttEmptyTranscriptError);
    expect(fetchStub.mock.calls.map(([url]) => url)).toEqual([
      'https://siliconflow.example/v1/audio/transcriptions',
      'https://siliconflow.example/v1/audio/transcriptions',
    ]);
  });

  it('logs sanitized provider error details without leaking the API key', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: 20015, message: 'Invalid audio format' }),
        { status: 400 },
      ),
    );

    await expect(
      new OpenAiCompatibleSttClient().transcribe(audio),
    ).rejects.toThrow('STT provider returned HTTP 400');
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
});
