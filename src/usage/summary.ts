import { z } from 'zod';

export const usageRecordSchema = z.object({
  timestamp: z.iso.datetime(),
  requestId: z.string(),
  model: z.string(),
  outcome: z.enum(['answered', 'truncated', 'refused', 'error', 'aborted']),
  refusalReason: z.enum(['no_sources', 'model_declined']).nullable(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheCreationTokens: z.number(),
  costUsd: z.number().nullable(),
  retrievalMs: z.number(),
  latencyMs: z.number(),
  timeToFirstTokenMs: z.number().nullable(),
  topScore: z.number(),
  // Present only when LOG_QUESTION_TEXT=true.
  question: z.string().optional(),
});

export type UsageRecord = z.infer<typeof usageRecordSchema>;

export interface UsageSummary {
  questions: number;
  byOutcome: Record<string, number>;
  inputTokens: number;
  outputTokens: number;
  totalCostUsd: number;
  costUnknown: number;
  avgCostPerQuestionUsd: number;
  latencyMs: { p50: number; p95: number };
  timeToFirstTokenMs: { p50: number; p95: number };
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? 0;
}

export function parseUsageLog(raw: string): UsageRecord[] {
  return raw
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => usageRecordSchema.parse(JSON.parse(line) as unknown));
}

export function summarize(
  records: readonly UsageRecord[],
  period: { since?: string; until?: string } = {},
): UsageSummary {
  const since = period.since === undefined ? -Infinity : Date.parse(period.since);
  const until = period.until === undefined ? Infinity : Date.parse(period.until);
  const inPeriod = records.filter((r) => {
    const t = Date.parse(r.timestamp);
    return t >= since && t < until;
  });

  const byOutcome: Record<string, number> = {};
  for (const r of inPeriod) byOutcome[r.outcome] = (byOutcome[r.outcome] ?? 0) + 1;
  const priced = inPeriod.filter((r) => r.costUsd !== null);
  const totalCost = priced.reduce((sum, r) => sum + (r.costUsd ?? 0), 0);
  const finished = inPeriod.filter((r) => r.outcome !== 'aborted');
  const firstTokens = inPeriod.flatMap((r) =>
    r.timeToFirstTokenMs === null ? [] : [r.timeToFirstTokenMs],
  );

  return {
    questions: inPeriod.length,
    byOutcome,
    inputTokens: inPeriod.reduce((n, r) => n + r.inputTokens, 0),
    outputTokens: inPeriod.reduce((n, r) => n + r.outputTokens, 0),
    totalCostUsd: Math.round(totalCost * 1e6) / 1e6,
    costUnknown: inPeriod.length - priced.length,
    avgCostPerQuestionUsd:
      priced.length === 0 ? 0 : Math.round((totalCost / priced.length) * 1e6) / 1e6,
    latencyMs: {
      p50: percentile(
        finished.map((r) => r.latencyMs),
        50,
      ),
      p95: percentile(
        finished.map((r) => r.latencyMs),
        95,
      ),
    },
    timeToFirstTokenMs: { p50: percentile(firstTokens, 50), p95: percentile(firstTokens, 95) },
  };
}
