import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';

export type RateBucket = 'chat' | 'global';

export interface RateDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Whole seconds until the window resets (contract section 7). */
  resetSeconds: number;
}

interface Window {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 60_000;

/** Fixed 60-second window per client and bucket, kept in memory. */
@Injectable()
export class RateLimitService {
  private readonly windows = new Map<string, Window>();
  private lastSweep = 0;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  limitFor(bucket: RateBucket): number {
    return bucket === 'chat'
      ? this.config.RATE_LIMIT_CHAT_PER_MINUTE
      : this.config.RATE_LIMIT_GLOBAL_PER_MINUTE;
  }

  hit(bucket: RateBucket, client: string): RateDecision {
    const now = this.clock.now();
    this.sweep(now);
    const key = `${bucket}:${client}`;
    let window = this.windows.get(key);
    if (!window || now >= window.resetAt) {
      window = { count: 0, resetAt: now + WINDOW_MS };
      this.windows.set(key, window);
    }
    window.count += 1;
    const limit = this.limitFor(bucket);
    return {
      allowed: window.count <= limit,
      limit,
      remaining: Math.max(0, limit - window.count),
      resetSeconds: Math.max(1, Math.ceil((window.resetAt - now) / 1000)),
    };
  }

  /** Drops expired windows so the map cannot grow without bound. */
  private sweep(now: number): void {
    if (now - this.lastSweep < WINDOW_MS) return;
    this.lastSweep = now;
    for (const [key, window] of this.windows) {
      if (now >= window.resetAt) this.windows.delete(key);
    }
  }
}
