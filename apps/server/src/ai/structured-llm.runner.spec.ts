const observedUpdates: Array<{
  name: string;
  asType: string | undefined;
  attrs: unknown;
}> = [];

jest.mock('@langfuse/tracing', () => {
  const actual = jest.requireActual('@langfuse/tracing');
  return {
    ...actual,
    startActiveObservation: jest.fn(
      (name: string, fn: (obs: any) => any, opts?: { asType?: string }) => {
        const fakeObs = {
          update: (attrs: unknown) => {
            observedUpdates.push({ name, asType: opts?.asType, attrs });
            return fakeObs;
          },
        };
        return fn(fakeObs);
      },
    ),
  };
});

import { resetEnvCacheForTest } from '../config/env';
import { AiInvalidOutputError, AiProviderError, AiTimeoutError } from './ai-errors';
import { OpenAiCompatibleLlmClient } from './openai-compatible-llm.client';
import { runStructuredJsonLlm } from './structured-llm.runner';

describe('OpenAiCompatibleLlmClient & runStructuredJsonLlm tracing', () => {
  beforeEach(() => {
    observedUpdates.length = 0;
    jest.replaceProperty(process, 'env', {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost/test',
      JWT_SECRET: 'test-jwt-secret-for-llm-client',
      LLM_BASE_URL: 'https://llm.example/v1/',
      LLM_API_KEY: 'test-llm-secret-key',
      LLM_MODEL: 'gpt-4o-mini',
    });
    resetEnvCacheForTest();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetEnvCacheForTest();
  });

  it('records generation attributes, usageDetails, and returns parsed LLM completion', async () => {
    const fetchStub = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          model: 'gpt-4o-mini-2024-07-18',
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: { prompt_tokens: 42, completion_tokens: 18, total_tokens: 60 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const client = new OpenAiCompatibleLlmClient();
    const res = await client.completeJson({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      traceName: 'test-task.attempt-1',
      traceMetadata: { attempt: 1 },
    });

    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      content: '{"ok":true}',
      model: 'gpt-4o-mini-2024-07-18',
      promptTokens: 42,
      completionTokens: 18,
    });
    expect(observedUpdates).toEqual([
      {
        name: 'test-task.attempt-1',
        asType: 'generation',
        attrs: expect.objectContaining({
          model: 'gpt-4o-mini',
          input: [
            { role: 'system', content: 'sys' },
            { role: 'user', content: 'usr' },
          ],
          metadata: expect.objectContaining({
            baseUrl: 'https://llm.example/v1',
            attempt: 1,
          }),
        }),
      },
      {
        name: 'test-task.attempt-1',
        asType: 'generation',
        attrs: {
          model: 'gpt-4o-mini-2024-07-18',
          output: { role: 'assistant', content: '{"ok":true}' },
          usageDetails: { input: 42, output: 18, total: 60 },
        },
      },
    ]);
  });

  it('records ERROR status on timeout and provider failure without leaking API key', async () => {
    const timeoutErr = new Error('Timed out');
    timeoutErr.name = 'TimeoutError';
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(timeoutErr);

    const client = new OpenAiCompatibleLlmClient();
    await expect(
      client.completeJson({
        systemPrompt: 'sys',
        userPrompt: 'usr',
        timeoutMs: 1000,
      }),
    ).rejects.toBeInstanceOf(AiTimeoutError);

    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('upstream error', { status: 502 }));

    await expect(
      client.completeJson({
        systemPrompt: 'sys',
        userPrompt: 'usr',
      }),
    ).rejects.toBeInstanceOf(AiProviderError);

    expect(
      observedUpdates.filter(
        (entry) =>
          (entry.attrs as { level?: string } | undefined)?.level === 'ERROR',
      ),
    ).toHaveLength(2);
    expect(JSON.stringify(observedUpdates)).not.toContain('test-llm-secret-key');
  });

  it('runs repair retry, postProcess, and fails fast on rejected validation', async () => {
    const completeJson = jest
      .fn()
      .mockResolvedValueOnce({ content: 'bad', model: 'm' })
      .mockResolvedValueOnce({ content: '{"value":1}', model: 'm' });

    const output = await runStructuredJsonLlm(
      { completeJson },
      {
        name: 'sample-task',
        asType: 'evaluator',
        feature: 'sample',
        traceInput: { q: 'hi' },
        systemPrompt: 'sys',
        userPrompt: 'usr',
        timeoutMs: 5000,
        validate: (raw) => {
          if (raw === 'bad') {
            return { ok: false, errorSummary: 'invalid json' };
          }
          return { ok: true, data: { value: 1 } };
        },
        buildRepairPrompt: (_orig, _bad, err) => `repair:${err}`,
        postProcess: (data) => ({ value: data.value + 1 }),
        retryExhaustedMessage: 'exhausted',
      },
    );

    expect(output).toEqual({ value: 2 });
    expect(completeJson).toHaveBeenCalledTimes(2);
    expect(completeJson).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ traceName: 'sample-task.attempt-1' }),
    );
    expect(completeJson).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        userPrompt: 'repair:invalid json',
        traceName: 'sample-task.repair-retry',
      }),
    );

    const rejectedClient = {
      completeJson: jest.fn().mockResolvedValue({ content: 'nope', model: 'm' }),
    };
    await expect(
      runStructuredJsonLlm(rejectedClient, {
        name: 'rejected-task',
        feature: 'sample',
        traceInput: {},
        systemPrompt: 'sys',
        userPrompt: 'usr',
        timeoutMs: 5000,
        validate: () => ({ ok: false, rejected: true }),
        buildRepairPrompt: () => 'repair',
        rejectedErrorMessage: 'rejected input',
        retryExhaustedMessage: 'exhausted',
      }),
    ).rejects.toThrow(AiInvalidOutputError);
    expect(rejectedClient.completeJson).toHaveBeenCalledTimes(1);
  });
});
