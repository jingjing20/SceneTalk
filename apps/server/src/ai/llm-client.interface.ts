export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  dailyRequestLimit: number;
}

export interface LlmCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
  traceName?: string;
  traceMetadata?: Record<string, unknown>;
}

export interface LlmCompletionResponse {
  content: string;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
}

export const LLM_CLIENT_TOKEN = Symbol('LLM_CLIENT_TOKEN');

export interface LlmClient {
  completeJson(request: LlmCompletionRequest): Promise<LlmCompletionResponse>;
}
