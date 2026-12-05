import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, toEnvelope } from './errors.js';
import { toErrorDetails } from './zod-validation.pipe.js';

/** Routes of the contract and the methods they accept; used to tell 404 from 405. */
export const KNOWN_ROUTES: Readonly<Record<string, readonly string[]>> = {
  '/api/health': ['GET'],
  '/api/sources': ['GET'],
  '/api/chat': ['POST'],
};

interface BodyParserError {
  status?: number;
  statusCode?: number;
  type?: string;
}

function isBodyParserError(error: unknown): error is Error & BodyParserError {
  return error instanceof Error && typeof (error as BodyParserError).type === 'string';
}

export function requestIdOf(res: Response): string {
  const header = res.getHeader('x-request-id');
  return typeof header === 'string' ? header : 'unknown';
}

/** Maps every thrown error to the contract envelope. Upstream messages and stacks never reach clients. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    const requestId = requestIdOf(res);
    const error = this.toAppError(exception, req);

    if (error.status >= 500) {
      const detail =
        exception instanceof Error ? (exception.stack ?? exception.message) : 'unknown';
      this.logger.error({ requestId, code: error.code, detail });
    }

    if (res.headersSent) {
      res.end();
      return;
    }
    for (const [name, value] of Object.entries(error.options.headers ?? {})) {
      res.setHeader(name, value);
    }
    res.status(error.status).json(toEnvelope(error, requestId));
  }

  private toAppError(exception: unknown, req: Request): AppError {
    if (exception instanceof AppError) return exception;
    if (exception instanceof ZodError) {
      return new AppError('invalid_request', undefined, {
        details: toErrorDetails(exception.issues),
      });
    }
    if (isBodyParserError(exception)) {
      const status = exception.status ?? exception.statusCode ?? 400;
      if (exception.type === 'entity.too.large') return new AppError('payload_too_large');
      if (status === 415) return new AppError('unsupported_media_type');
      return new AppError('invalid_request', 'The request body is not valid JSON.');
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status === 404) {
        const path = (req.originalUrl.split('?')[0] ?? '').replace(/\/+$/, '');
        const allowed = KNOWN_ROUTES[path];
        if (allowed && !allowed.includes(req.method)) {
          return new AppError('method_not_allowed', undefined, {
            headers: { Allow: allowed.join(', ') },
          });
        }
        return new AppError('not_found');
      }
      if (status === 405) return new AppError('method_not_allowed');
      if (status === 413) return new AppError('payload_too_large');
      if (status === 415) return new AppError('unsupported_media_type');
      if (status < 500) return new AppError('invalid_request');
    }
    return new AppError('internal_error');
  }
}
