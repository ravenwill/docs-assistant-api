import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseEnv } from '../config/env.schema.js';
import { estimateCost, ZERO_USAGE } from './cost-calculator.js';
import { loadPricing, type PricingTable } from './pricing.js';
import { parseUsageLog, percentile, summarize, type UsageRecord } from './summary.js';
import { UsageTracker } from './usage-tracker.js';

const pricing: PricingTable = {
  version: 'test-1',
  currency: 'USD',
  verifiedAt: '2026-01-01',
  source: 'https://example.com/pricing',
  models: {
    m: { inputPerMTok: 3, outputPerMTok: 15, cacheReadPerMTok: 0.3, cacheWritePerMTok: 3.75 },
  },
};

describe('estimateCost', () => {
  it('computes cost from the four token classes at six decimals', () => {
    const cost = estimateCost(pricing, 'm', {
      inputTokens: 1000,
      outputTokens: 500,
      cacheReadTokens: 2000,
      cacheCreationTokens: 100,
    });
    expect(cost).toEqual({ costUsd: 0.011475, pricingVersion: 'test-1' });
  });

  it('is zero for the no-model sentinel and null for an unknown model', () => {
    expect(estimateCost(pricing, 'none', ZERO_USAGE)).toEqual({
      costUsd: 0,
      pricingVersion: 'test-1',
    });
    expect(estimateCost(pricing, 'other', ZERO_USAGE)).toEqual({
      costUsd: null,
      pricingVersion: null,
    });
  });

  it('knows the default model in the shipped pricing.json', () => {
    const shipped = loadPricing('pricing.json');
    const config = parseEnv({ LLM_MODE: 'fake' });
    expect(shipped.models[config.CLAUDE_MODEL]).toBeDefined();
  });
});

function record(partial: Partial<UsageRecord>): UsageRecord {
  return {
    timestamp: '2026-12-01T10:00:00.000Z',
    requestId: 'r',
    model: 'm',
    outcome: 'answered',
    refusalReason: null,
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    costUsd: 0.01,
    retrievalMs: 1,
    latencyMs: 100,
    timeToFirstTokenMs: 40,
    topScore: 9,
    ...partial,
  };
}

describe('usage summary', () => {
  it('computes percentiles by nearest rank', () => {
    expect(percentile([], 50)).toBe(0);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)).toBe(5);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
  });

  it('summarises outcomes, cost, unknown cost and the period filter', () => {
    const records = [
      record({}),
      record({ outcome: 'refused', costUsd: 0, latencyMs: 5, timeToFirstTokenMs: null }),
      record({ costUsd: null }),
      record({ timestamp: '2026-11-01T00:00:00.000Z' }),
    ];
    const all = summarize(records);
    expect(all.questions).toBe(4);
    expect(all.byOutcome).toEqual({ answered: 3, refused: 1 });
    expect(all.costUnknown).toBe(1);
    expect(all.totalCostUsd).toBe(0.02);
    const december = summarize(records, { since: '2026-12-01T00:00:00.000Z' });
    expect(december.questions).toBe(3);
  });

  it('parses a JSONL log and rejects malformed lines', () => {
    const raw = `${JSON.stringify(record({}))}\n\n${JSON.stringify(record({ requestId: 'b' }))}\n`;
    expect(parseUsageLog(raw)).toHaveLength(2);
    expect(() => parseUsageLog('{"nope":1}')).toThrow();
  });
});

describe('UsageTracker', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const entry = (costUsd: number | null) => {
    const { timestamp: _t, question: _q, ...rest } = record({ costUsd });
    return rest;
  };

  it('accumulates spend, enforces the budget and resets at UTC midnight', () => {
    let now = Date.parse('2026-12-01T23:00:00.000Z');
    const config = parseEnv({ LLM_MODE: 'fake', DAILY_BUDGET_USD: '0.05', USAGE_LOG_FILE: '' });
    const tracker = new UsageTracker(config, { now: () => now });
    expect(tracker.isBudgetExceeded()).toBe(false);
    tracker.record(entry(0.03));
    tracker.record(entry(null));
    expect(tracker.isBudgetExceeded()).toBe(false);
    tracker.record(entry(0.03));
    expect(tracker.isBudgetExceeded()).toBe(true);
    expect(tracker.secondsUntilReset()).toBe(3600);
    now = Date.parse('2026-12-02T00:00:01.000Z');
    expect(tracker.isBudgetExceeded()).toBe(false);
    expect(tracker.spentToday()).toBe(0);
  });

  it('never exceeds when the budget is 0 (disabled)', () => {
    const config = parseEnv({ LLM_MODE: 'fake', DAILY_BUDGET_USD: '0', USAGE_LOG_FILE: '' });
    const tracker = new UsageTracker(config, { now: () => 0 });
    tracker.record(entry(1000));
    expect(tracker.isBudgetExceeded()).toBe(false);
  });

  it('appends JSONL and stores question text only when enabled', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'usage-'));
    dirs.push(dir);
    const file = path.join(dir, 'nested', 'usage.jsonl');
    const off = new UsageTracker(parseEnv({ LLM_MODE: 'fake', USAGE_LOG_FILE: file }), {
      now: () => 1_000,
    });
    off.record(entry(0.01), 'secret question');
    const on = new UsageTracker(
      parseEnv({ LLM_MODE: 'fake', USAGE_LOG_FILE: file, LOG_QUESTION_TEXT: 'true' }),
      { now: () => 2_000 },
    );
    on.record(entry(0.01), 'visible question');
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).not.toContain('secret question');
    expect(lines[1]).toContain('visible question');
    expect(parseUsageLog(lines.join('\n'))).toHaveLength(2);
  });
});
