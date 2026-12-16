import type { AppEnv } from '../../config/env';
import {
  getTraceContext,
  initLangfuse,
  isLangfuseEnabled,
  runWithTraceContext,
  setTraceContext,
} from './langfuse';

function makeEnv(overrides: Partial<AppEnv> = {}): AppEnv {
  return {
    PORT: 3000,
    NODE_ENV: 'development',
    APP_ROLE: 'all',
    DATABASE_URL: 'postgresql://test@127.0.0.1:5432/scenetalk',
    REDIS_HOST: '127.0.0.1',
    REDIS_PORT: 6379,
    REDIS_PASSWORD: '',
    JWT_SECRET: 'test-secret-key-at-least-16-chars',
    JWT_EXPIRES_IN: '30d',
    LLM_BASE_URL: 'https://api.openai.com/v1',
    LLM_API_KEY: '',
    LLM_MODEL: 'gpt-4o-mini',
    SILICONFLOW_STT_BASE_URL: 'https://api.siliconflow.cn/v1',
    SILICONFLOW_API_KEY: '',
    SILICONFLOW_STT_MODEL: 'Qwen/Qwen3-ASR-1.7B',
    SILICONFLOW_TTS_BASE_URL: 'https://api.siliconflow.cn/v1',
    SILICONFLOW_TTS_MODEL: 'FunAudioLLM/CosyVoice2-0.5B',
    SILICONFLOW_TTS_VOICE: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    AI_DAILY_REQUEST_LIMIT: 2000,
    TTS_DAILY_REQUEST_LIMIT: 2000,
    LANGFUSE_ENABLED: false,
    LANGFUSE_PUBLIC_KEY: '',
    LANGFUSE_SECRET_KEY: '',
    LANGFUSE_BASE_URL: 'https://cloud.langfuse.com',
    LANGFUSE_TRACING_ENVIRONMENT: '',
    ...overrides,
  };
}

describe('langfuse observability helpers', () => {
  it('stays disabled when LANGFUSE_ENABLED is false, NODE_ENV is test, or credentials are empty', () => {
    expect(
      initLangfuse(
        makeEnv({
          NODE_ENV: 'development',
          LANGFUSE_ENABLED: false,
          LANGFUSE_PUBLIC_KEY: 'pk-lf-test',
          LANGFUSE_SECRET_KEY: 'sk-lf-test',
        }),
      ),
    ).toBe(false);
    expect(
      initLangfuse(
        makeEnv({
          NODE_ENV: 'test',
          LANGFUSE_ENABLED: true,
          LANGFUSE_PUBLIC_KEY: 'pk-lf-test',
          LANGFUSE_SECRET_KEY: 'sk-lf-test',
        }),
      ),
    ).toBe(false);
    expect(
      initLangfuse(
        makeEnv({
          NODE_ENV: 'development',
          LANGFUSE_ENABLED: true,
        }),
      ),
    ).toBe(false);
    expect(isLangfuseEnabled()).toBe(false);
  });

  it('isolates and merges async trace context across nested scopes', async () => {
    expect(getTraceContext()).toEqual({});

    await runWithTraceContext(
      { requestId: 'req-1', tags: ['http'], metadata: { route: 'turn' } },
      async () => {
        setTraceContext({ userId: 'user-1' });
        expect(getTraceContext()).toEqual({
          requestId: 'req-1',
          userId: 'user-1',
          tags: ['http'],
          metadata: { route: 'turn' },
        });

        await runWithTraceContext(
          {
            sessionId: 'sess-1',
            tags: ['conversation'],
            metadata: { mode: 'practice' },
          },
          async () => {
            expect(getTraceContext()).toEqual({
              requestId: 'req-1',
              userId: 'user-1',
              sessionId: 'sess-1',
              tags: ['http', 'conversation'],
              metadata: { route: 'turn', mode: 'practice' },
            });
          },
        );

        expect(getTraceContext().sessionId).toBeUndefined();
      },
    );

    expect(getTraceContext()).toEqual({});
  });
});
