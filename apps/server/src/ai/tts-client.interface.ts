export interface TtsSynthesizeOptions {
  languageCode?: string;
  voice?: string;
  speed?: number;
}

export interface TtsSynthesizeResult {
  audioBuffer: Buffer;
  mimeType: string;
  durationMs?: number;
}

export const TTS_CLIENT_TOKEN = Symbol('TTS_CLIENT_TOKEN');

export interface TtsClient {
  synthesize(
    text: string,
    options?: TtsSynthesizeOptions,
  ): Promise<TtsSynthesizeResult>;
}
