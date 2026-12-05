import * as path from 'path';
import * as dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const appRoleSchema = z.enum(['all', 'api', 'worker']);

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
  STT_PROVIDER: z.enum(['groq', 'siliconflow']).default('groq'),
  STT_BASE_URL: z.string().url().default('https://api.groq.com/openai/v1'),
  STT_API_KEY: z.string().trim().default(''),
  STT_MODEL: z.string().min(1).default('whisper-large-v3'),
  SILICONFLOW_STT_BASE_URL: z.string().url().default('https://api.siliconflow.cn/v1'),
  SILICONFLOW_API_KEY: z.string().trim().default(''),
  SILICONFLOW_STT_MODEL: z.string().min(1).default('FunAudioLLM/SenseVoiceSmall'),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(0).default(200),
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
