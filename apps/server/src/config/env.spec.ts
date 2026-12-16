import { getEnv, resetEnvCacheForTest } from './env';

describe('env config defaults (I9) [auto]', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCacheForTest();
  });

  it('defaults AI_DAILY_REQUEST_LIMIT and TTS_DAILY_REQUEST_LIMIT to 2000 when unset', () => {
    delete process.env.AI_DAILY_REQUEST_LIMIT;
    delete process.env.TTS_DAILY_REQUEST_LIMIT;
    process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:5432/scenetalk';
    process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
    resetEnvCacheForTest();

    const parsed = getEnv();
    expect(parsed.AI_DAILY_REQUEST_LIMIT).toBe(2000);
    expect(parsed.TTS_DAILY_REQUEST_LIMIT).toBe(2000);
  });

  it('defaults Langfuse disabled with empty keys and treats empty LANGFUSE_BASE_URL as default cloud URL', () => {
    delete process.env.LANGFUSE_ENABLED;
    delete process.env.LANGFUSE_PUBLIC_KEY;
    delete process.env.LANGFUSE_SECRET_KEY;
    process.env.LANGFUSE_BASE_URL = '   ';
    process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:5432/scenetalk';
    process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
    resetEnvCacheForTest();

    const parsed = getEnv();
    expect(parsed.LANGFUSE_ENABLED).toBe(false);
    expect(parsed.LANGFUSE_PUBLIC_KEY).toBe('');
    expect(parsed.LANGFUSE_SECRET_KEY).toBe('');
    expect(parsed.LANGFUSE_BASE_URL).toBe('https://cloud.langfuse.com');
    expect(parsed.LANGFUSE_TRACING_ENVIRONMENT).toBe('');
  });

  it('parses LANGFUSE_ENABLED strictly and rejects invalid boolean strings', () => {
    process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:5432/scenetalk';
    process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';

    process.env.LANGFUSE_ENABLED = 'false';
    resetEnvCacheForTest();
    expect(getEnv().LANGFUSE_ENABLED).toBe(false);

    process.env.LANGFUSE_ENABLED = 'true';
    resetEnvCacheForTest();
    expect(getEnv().LANGFUSE_ENABLED).toBe(true);

    process.env.LANGFUSE_ENABLED = 'ture';
    resetEnvCacheForTest();
    expect(() => getEnv()).toThrow();
  });
});
