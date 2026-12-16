import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { runWithTraceContext } from '../observability/langfuse';

export interface RequestWithContext extends Request {
  requestId?: string;
  user?: {
    userId?: string;
    email?: string;
  };
}

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{4,64}$/;

export function resolveRequestId(headerValue: string | string[] | undefined): string {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const trimmed = raw?.trim();
  if (trimmed && SAFE_REQUEST_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return randomUUID();
}

export function sanitizeRequestPath(rawUrl: string | undefined): string {
  if (!rawUrl) {
    return '/';
  }
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

export function createRequestLoggingMiddleware(
  logger: Pick<Logger, 'log' | 'warn' | 'error'> = new Logger('HTTP'),
) {
  return (req: RequestWithContext, res: Response, next: NextFunction): void => {
    const startMs = Date.now();
    const requestId = resolveRequestId(req.headers?.[REQUEST_ID_HEADER]);
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const latencyMs = Date.now() - startMs;
      const path = sanitizeRequestPath(req.originalUrl ?? req.url);
      const userId = req.user?.userId;
      const userSuffix = userId ? ` userId=${userId}` : '';
      const message = `[${requestId}] ${req.method} ${path} ${res.statusCode} ${latencyMs}ms${userSuffix}`;

      if (res.statusCode >= 500) {
        logger.error(message);
      } else if (res.statusCode >= 400) {
        logger.warn(message);
      } else {
        logger.log(message);
      }
    });

    runWithTraceContext({ requestId }, () => {
      next();
    });
  };
}
