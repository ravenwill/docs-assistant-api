import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NextFunction, Request, Response } from 'express';

const CLIENT_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Reuses a well-formed client `X-Request-Id`, otherwise generates a UUID v4 (contract section 1).
 * Idempotent: the logger and the middleware may both call it, the first call wins.
 */
export function ensureRequestId(req: IncomingMessage, res: ServerResponse): string {
  const existing = res.getHeader('x-request-id');
  if (typeof existing === 'string') return existing;
  const supplied = req.headers['x-request-id'];
  const id =
    typeof supplied === 'string' && CLIENT_ID_PATTERN.test(supplied) ? supplied : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  ensureRequestId(req, res);
  next();
}
