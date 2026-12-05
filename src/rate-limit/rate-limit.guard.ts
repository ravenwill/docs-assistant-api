import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  type CustomDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { AppError } from '../common/errors.js';
import { UsageTracker } from '../usage/usage-tracker.js';
import { RateLimitService, type RateBucket } from './rate-limit.service.js';

const BUCKET_KEY = 'rate-limit-bucket';

/** Routes use the `global` bucket unless they say otherwise. `POST /api/chat` uses `chat`. */
export const RateLimitBucket = (bucket: RateBucket): CustomDecorator =>
  SetMetadata(BUCKET_KEY, bucket);

/** Applied to every route: counts the request, sets the RateLimit-* headers, rejects with 429. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly limiter: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const bucket = this.reflector.getAllAndOverride<RateBucket | undefined>(BUCKET_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const decision = this.limiter.hit(bucket ?? 'global', req.ip ?? 'unknown');

    res.setHeader('RateLimit-Limit', String(decision.limit));
    res.setHeader('RateLimit-Remaining', String(decision.remaining));
    res.setHeader('RateLimit-Reset', String(decision.resetSeconds));
    if (decision.allowed) return true;

    throw new AppError(
      'rate_limited',
      `Too many requests. Try again in ${decision.resetSeconds} seconds.`,
      { headers: { 'Retry-After': String(decision.resetSeconds) } },
    );
  }
}

/** Stops chat requests before any work once the estimated daily spend reached the cap. */
@Injectable()
export class BudgetGuard implements CanActivate {
  constructor(private readonly usage: UsageTracker) {}

  canActivate(): boolean {
    if (!this.usage.isBudgetExceeded()) return true;
    throw new AppError('budget_exceeded', undefined, {
      headers: { 'Retry-After': String(this.usage.secondsUntilReset()) },
    });
  }
}
