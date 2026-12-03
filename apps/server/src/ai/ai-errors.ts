export class AiTimeoutError extends Error {
  readonly code = 'AI_TIMEOUT';

  constructor(message = 'AI model request timed out') {
    super(message);
    this.name = 'AiTimeoutError';
  }
}

export class AiInvalidOutputError extends Error {
  readonly code = 'AI_INVALID_OUTPUT';

  constructor(message = 'AI model output failed schema validation') {
    super(message);
    this.name = 'AiInvalidOutputError';
  }
}

export class AiQuotaExceededError extends Error {
  readonly code = 'AI_QUOTA_EXCEEDED';

  constructor(message = 'Daily AI request quota exceeded') {
    super(message);
    this.name = 'AiQuotaExceededError';
  }
}

export class AiProviderError extends Error {
  readonly code = 'AI_PROVIDER_ERROR';

  constructor(message = 'AI provider request failed') {
    super(message);
    this.name = 'AiProviderError';
  }
}
