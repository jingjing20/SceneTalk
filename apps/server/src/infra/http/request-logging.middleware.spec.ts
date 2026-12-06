import { EventEmitter } from 'events';
import { Response } from 'express';
import {
  createRequestLoggingMiddleware,
  RequestWithContext,
  resolveRequestId,
  sanitizeRequestPath,
} from './request-logging.middleware';

describe('request-logging.middleware', () => {
  it('sanitizes query parameters from logged request paths', () => {
    expect(sanitizeRequestPath('/api/v1/auth/login?token=secret')).toBe(
      '/api/v1/auth/login',
    );
    expect(sanitizeRequestPath('/api/v1/health')).toBe('/api/v1/health');
    expect(sanitizeRequestPath(undefined)).toBe('/');
  });

  it('reuses safe incoming x-request-id and regenerates invalid ones', () => {
    expect(resolveRequestId('req_1234-abcd')).toBe('req_1234-abcd');
    const generated = resolveRequestId('bad id with spaces\n');
    expect(generated).not.toContain(' ');
    expect(generated.length).toBeGreaterThan(10);
  });

  it('attaches X-Request-Id header and logs status levels with userId when authenticated', () => {
    const logger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const middleware = createRequestLoggingMiddleware(logger);

    const req = {
      method: 'POST',
      originalUrl: '/api/v1/auth/login?foo=bar',
      headers: { 'x-request-id': 'req-test-01' },
      user: { userId: 'user-123' },
    } as unknown as RequestWithContext;

    const emitter = new EventEmitter();
    const setHeader = jest.fn();
    const res = Object.assign(emitter, {
      statusCode: 401,
      setHeader,
    }) as unknown as Response;

    const next = jest.fn();
    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.requestId).toBe('req-test-01');
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', 'req-test-01');

    emitter.emit('finish');
    expect(logger.warn).toHaveBeenCalledTimes(1);
    const logged = logger.warn.mock.calls[0]?.[0] as string;
    expect(logged).toContain('[req-test-01] POST /api/v1/auth/login 401');
    expect(logged).toContain('userId=user-123');
    expect(logged).not.toContain('foo=bar');
  });
});
