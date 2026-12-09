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

export class SttTimeoutError extends Error {
  readonly code = 'STT_TIMEOUT';

  constructor(message = 'STT request timed out') {
    super(message);
    this.name = 'SttTimeoutError';
  }
}

export class SttProviderError extends Error {
  readonly code = 'STT_PROVIDER_ERROR';

  constructor(message = 'STT provider request failed') {
    super(message);
    this.name = 'SttProviderError';
  }
}

export class SttEmptyTranscriptError extends Error {
  readonly code = 'STT_EMPTY_TRANSCRIPT';

  constructor(message = 'No recognizable speech detected in audio') {
    super(message);
    this.name = 'SttEmptyTranscriptError';
  }
}

export class TtsTimeoutError extends Error {
  readonly code = 'TTS_TIMEOUT';

  constructor(message = 'TTS request timed out') {
    super(message);
    this.name = 'TtsTimeoutError';
  }
}

export class TtsProviderError extends Error {
  readonly code = 'TTS_PROVIDER_ERROR';

  constructor(message = 'TTS provider request failed') {
    super(message);
    this.name = 'TtsProviderError';
  }
}
