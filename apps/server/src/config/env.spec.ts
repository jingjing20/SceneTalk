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
});
