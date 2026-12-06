import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import {
  RequestWithContext,
  sanitizeRequestPath,
} from './request-logging.middleware';

export interface ApiErrorBody {
  code: string;
  message: string;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request =
      typeof http.getRequest === 'function'
        ? http.getRequest<RequestWithContext>()
        : undefined;
    const reqTag = this.formatRequestTag(request);

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      const body = this.normalizeHttpError(status, raw);
      if (status >= 500) {
        this.logger.error(`${reqTag} -> ${status} code=${body.code}`);
      } else {
        this.logger.warn(`${reqTag} -> ${status} code=${body.code}`);
      }
      response.status(status).json(body);
      return;
    }

    this.logger.error(
      `Unhandled server error ${reqTag}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    } satisfies ApiErrorBody);
  }

  private formatRequestTag(request: RequestWithContext | undefined): string {
    if (!request) {
      return '[no-req]';
    }
    const reqId = request.requestId ?? 'no-id';
    const method = request.method ?? 'UNKNOWN';
    const path = sanitizeRequestPath(request.originalUrl ?? request.url);
    const userSuffix = request.user?.userId ? ` userId=${request.user.userId}` : '';
    return `[${reqId}] ${method} ${path}${userSuffix}`;
  }

  private normalizeHttpError(status: number, raw: string | object): ApiErrorBody {
    if (typeof raw === 'string') {
      return { code: this.defaultCode(status), message: raw };
    }

    const record = raw as Record<string, unknown>;
    const code = typeof record.code === 'string' ? record.code : this.defaultCode(status);
    const message = Array.isArray(record.message)
      ? record.message.join('; ')
      : typeof record.message === 'string'
        ? record.message
        : 'Request failed';

    return { code, message };
  }

  private defaultCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_ERROR';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'TOO_MANY_REQUESTS';
      default:
        return 'HTTP_ERROR';
    }
  }
}
