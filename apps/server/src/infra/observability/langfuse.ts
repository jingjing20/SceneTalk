import { AsyncLocalStorage } from 'async_hooks';
import { Logger } from '@nestjs/common';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import {
  getActiveTraceId,
  propagateAttributes,
  PropagateAttributesParams,
} from '@langfuse/tracing';
import { NodeSDK } from '@opentelemetry/sdk-node';
import type { AppEnv } from '../../config/env';

const MAX_PROPAGATED_VALUE_LENGTH = 200;
const MAX_ENVIRONMENT_LENGTH = 40;

export interface TraceContext {
  userId?: string;
  sessionId?: string;
  requestId?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

interface LangfuseRuntime {
  sdk: NodeSDK;
  processor: LangfuseSpanProcessor;
}

const traceContextStorage = new AsyncLocalStorage<TraceContext>();
const logger = new Logger('Langfuse');

let runtime: LangfuseRuntime | null = null;

export function runWithTraceContext<T>(patch: TraceContext, fn: () => T): T {
  const current = traceContextStorage.getStore();
  const merged = mergeTraceContext(current, patch);
  return traceContextStorage.run(merged, fn);
}

export function setTraceContext(patch: TraceContext): void {
  const current = traceContextStorage.getStore();
  if (!current) {
    return;
  }
  if (patch.userId !== undefined) {
    current.userId = patch.userId;
  }
  if (patch.sessionId !== undefined) {
    current.sessionId = patch.sessionId;
  }
  if (patch.requestId !== undefined) {
    current.requestId = patch.requestId;
  }
  if (patch.tags?.length) {
    current.tags = mergeTags(current.tags, patch.tags);
  }
  if (patch.metadata) {
    current.metadata = { ...(current.metadata ?? {}), ...patch.metadata };
  }
}

export function getTraceContext(): TraceContext {
  return traceContextStorage.getStore() ?? {};
}

export function isLangfuseEnabled(): boolean {
  return runtime !== null;
}

export function initLangfuse(env: AppEnv): boolean {
  if (runtime) {
    return true;
  }
  if (!env.LANGFUSE_ENABLED || env.NODE_ENV === 'test') {
    return false;
  }
  if (!env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY) {
    logger.warn(
      'LANGFUSE_ENABLED=true but LANGFUSE_PUBLIC_KEY or LANGFUSE_SECRET_KEY is missing; tracing remains disabled',
    );
    return false;
  }

  const environment = sanitizeEnvironment(
    env.LANGFUSE_TRACING_ENVIRONMENT || env.NODE_ENV,
  );
  const processor = new LangfuseSpanProcessor({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
    environment,
  });

  const sdk = new NodeSDK({
    serviceName: 'scenetalk-server',
    autoDetectResources: false,
    spanProcessors: [processor],
  });
  sdk.start();

  runtime = { sdk, processor };
  logger.log(
    `Langfuse tracing initialized (baseUrl=${env.LANGFUSE_BASE_URL}, env=${environment})`,
  );
  return true;
}

export async function flushLangfuse(): Promise<void> {
  if (!runtime) {
    return;
  }
  await runtime.processor.forceFlush();
}

export async function shutdownLangfuse(): Promise<void> {
  if (!runtime) {
    return;
  }
  const active = runtime;
  runtime = null;
  try {
    await active.processor.forceFlush();
  } finally {
    await active.sdk.shutdown();
  }
}

export interface PropagatedTraceScope {
  traceName?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export function runInPropagatedTraceScope<T>(
  scope: PropagatedTraceScope,
  fn: () => T,
): T {
  const ctx = getTraceContext();
  const params = buildPropagateParams(ctx, scope);
  if (Object.keys(params).length === 0) {
    return fn();
  }
  return propagateAttributes(params, fn);
}

export function getCurrentTraceId(): string | undefined {
  return getActiveTraceId();
}

function buildPropagateParams(
  ctx: TraceContext,
  scope: PropagatedTraceScope,
): PropagateAttributesParams {
  const params: PropagateAttributesParams = {};

  if (ctx.userId) {
    params.userId = truncate(ctx.userId, MAX_PROPAGATED_VALUE_LENGTH);
  }
  if (ctx.sessionId) {
    params.sessionId = truncate(ctx.sessionId, MAX_PROPAGATED_VALUE_LENGTH);
  }
  if (scope.traceName) {
    params.traceName = truncate(scope.traceName, MAX_PROPAGATED_VALUE_LENGTH);
  }

  const tags = mergeTags(ctx.tags, scope.tags);
  if (tags.length > 0) {
    params.tags = tags;
  }

  const metadata = sanitizePropagatedMetadata({
    ...(ctx.requestId ? { requestId: ctx.requestId } : {}),
    ...(ctx.metadata ?? {}),
    ...(scope.metadata ?? {}),
  });
  if (Object.keys(metadata).length > 0) {
    params.metadata = metadata;
  }

  return params;
}

function mergeTraceContext(
  current: TraceContext | undefined,
  patch: TraceContext,
): TraceContext {
  return {
    userId: patch.userId ?? current?.userId,
    sessionId: patch.sessionId ?? current?.sessionId,
    requestId: patch.requestId ?? current?.requestId,
    tags: mergeTags(current?.tags, patch.tags),
    metadata:
      current?.metadata || patch.metadata
        ? { ...(current?.metadata ?? {}), ...(patch.metadata ?? {}) }
        : undefined,
  };
}

function mergeTags(a?: string[], b?: string[]): string[] {
  const merged = new Set<string>();
  for (const tag of a ?? []) {
    if (tag) merged.add(tag);
  }
  for (const tag of b ?? []) {
    if (tag) merged.add(tag);
  }
  return [...merged];
}

function sanitizePropagatedMetadata(
  raw: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value === 'boolean' || typeof value === 'number') {
      result[key] = value;
      continue;
    }
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    if (!text) {
      continue;
    }
    // Leave room for JSON string quotes so encoded metadata stays within Langfuse's 200-char limit.
    result[key] = truncate(text, MAX_PROPAGATED_VALUE_LENGTH - 2);
  }
  return result;
}

function sanitizeEnvironment(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, MAX_ENVIRONMENT_LENGTH);
  if (!cleaned || cleaned.startsWith('langfuse')) {
    return 'development';
  }
  return cleaned;
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}
