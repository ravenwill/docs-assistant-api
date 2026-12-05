import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import type { UsageRecord } from './summary.js';

const DAY_MS = 86_400_000;

/**
 * Per-question usage log and the in-memory daily spend counter (ADR-0006).
 * The counter resets at 00:00 UTC and on restart (documented limitation).
 */
@Injectable()
export class UsageTracker {
  private readonly logger = new Logger(UsageTracker.name);
  private day = -1;
  private spentUsd = 0;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  spentToday(): number {
    this.rollDay();
    return this.spentUsd;
  }

  isBudgetExceeded(): boolean {
    return this.config.DAILY_BUDGET_USD > 0 && this.spentToday() >= this.config.DAILY_BUDGET_USD;
  }

  /** Whole seconds until the next UTC midnight, at least 1. */
  secondsUntilReset(): number {
    const now = this.clock.now();
    return Math.max(1, Math.ceil(((Math.floor(now / DAY_MS) + 1) * DAY_MS - now) / 1000));
  }

  record(entry: Omit<UsageRecord, 'timestamp' | 'question'>, question?: string): void {
    this.rollDay();
    this.spentUsd += entry.costUsd ?? 0;
    const record: UsageRecord = {
      timestamp: new Date(this.clock.now()).toISOString(),
      ...entry,
      // Question text is stored only when explicitly enabled (AC-6.4).
      ...(this.config.LOG_QUESTION_TEXT && question !== undefined ? { question } : {}),
    };
    // No prompts, documents, headers or keys here: only counts, ids, timings and the outcome.
    this.logger.log({ msg: 'usage', ...record, question: undefined });
    this.append(record);
  }

  private append(record: UsageRecord): void {
    const file = this.config.USAGE_LOG_FILE;
    if (file === '') return;
    try {
      mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
      appendFileSync(path.resolve(file), `${JSON.stringify(record)}\n`, 'utf8');
    } catch (error) {
      this.logger.error({
        msg: 'usage log write failed',
        detail: error instanceof Error ? error.message : 'unknown error',
      });
    }
  }

  private rollDay(): void {
    const today = Math.floor(this.clock.now() / DAY_MS);
    if (today !== this.day) {
      this.day = today;
      this.spentUsd = 0;
    }
  }
}
