export interface SttTranscribeRequest {
  audioBuffer: Buffer;
  filename: string;
  mimeType: string;
  language?: string;
  timeoutMs?: number;
}

export interface SttTranscribeResult {
  transcript: string;
  durationMs?: number;
  model: string;
}

export const STT_CLIENT_TOKEN = Symbol('STT_CLIENT_TOKEN');

export interface SttClient {
  transcribe(request: SttTranscribeRequest): Promise<SttTranscribeResult>;
}
