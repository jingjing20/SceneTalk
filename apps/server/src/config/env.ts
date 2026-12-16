import * as path from 'path';
import * as dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const appRoleSchema = z.enum(['all', 'api', 'worker']);

const optionalUrlWithDefault = (defaultUrl: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().url().default(defaultUrl),
  );

const booleanFlagWithDefault = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === null) {
      return defaultValue;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === '') return defaultValue;
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return value;
  }, z.boolean());

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ROLE: appRoleSchema.default('all'),
  DATABASE_URL: z.string().min(1),
  REDIS_HOST: z.string().min(1).default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().min(1).default('30d'),
  LLM_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().min(1).default('gpt-4o-mini'),
  SILICONFLOW_STT_BASE_URL: z.string().url().default('https://api.siliconflow.cn/v1'),
  SILICONFLOW_API_KEY: z.string().trim().default(''),
  SILICONFLOW_STT_MODEL: z.string().min(1).default('Qwen/Qwen3-ASR-1.7B'),
  SILICONFLOW_TTS_BASE_URL: z.string().url().default('https://api.siliconflow.cn/v1'),
  SILICONFLOW_TTS_MODEL: z.string().min(1).default('FunAudioLLM/CosyVoice2-0.5B'),
  SILICONFLOW_TTS_VOICE: z.string().min(1).default('FunAudioLLM/CosyVoice2-0.5B:anna'),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(0).default(2000),
  TTS_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(0).default(2000),
  LANGFUSE_ENABLED: booleanFlagWithDefault(false),
  LANGFUSE_PUBLIC_KEY: z.string().trim().optional().default(''),
  LANGFUSE_SECRET_KEY: z.string().trim().optional().default(''),
  LANGFUSE_BASE_URL: optionalUrlWithDefault('https://cloud.langfuse.com'),
  LANGFUSE_TRACING_ENVIRONMENT: z.string().trim().optional().default(''),
});

export type AppRole = z.infer<typeof appRoleSchema>;
export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = envSchema.parse(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
