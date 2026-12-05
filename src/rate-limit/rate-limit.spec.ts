import { describe, expect, it } from 'vitest';
import { parseEnv } from '../config/env.schema.js';
import { RateLimitService } from './rate-limit.service.js';

describe('RateLimitService', () => {
  const make = (now: { value: number }) =>
    new RateLimitService(
      parseEnv({
        LLM_MODE: 'fake',
        RATE_LIMIT_CHAT_PER_MINUTE: '2',
        RATE_LIMIT_GLOBAL_PER_MINUTE: '5',
      }),
      { now: () => now.value },
    );

  it('allows up to the limit then rejects, with remaining and reset seconds', () => {
    const now = { value: 0 };
    const limiter = make(now);
    expect(limiter.hit('chat', 'a')).toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      resetSeconds: 60,
    });
    expect(limiter.hit('chat', 'a').remaining).toBe(0);
    now.value = 10_500;
    const blocked = limiter.hit('chat', 'a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.resetSeconds).toBe(50);
  });

  it('keeps separate counters per client and bucket and starts a new window after 60s', () => {
    const now = { value: 0 };
    const limiter = make(now);
    limiter.hit('chat', 'a');
    limiter.hit('chat', 'a');
    expect(limiter.hit('chat', 'b').allowed).toBe(true);
    expect(limiter.hit('global', 'a').limit).toBe(5);
    now.value = 60_000;
    expect(limiter.hit('chat', 'a').allowed).toBe(true);
  });

  it('sweeps expired windows', () => {
    const now = { value: 0 };
    const limiter = make(now);
    for (let i = 0; i < 50; i++) limiter.hit('chat', `c${i}`);
    now.value = 200_000;
    limiter.hit('chat', 'late');
    expect((limiter as unknown as { windows: Map<string, unknown> }).windows.size).toBe(1);
  });
});
