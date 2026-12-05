import type { Thresholds } from './schema.js';

export interface CaseOutcome {
  id: string;
  answerable: boolean;
  expectedSourceIds: readonly string[];
  /** Source id of each retrieved chunk, best first (duplicates kept, they are separate chunks). */
  rankedSourceIds: readonly string[];
  topScore: number;
}

export interface RetrievalMetrics {
  answerableCases: number;
  unanswerableCases: number;
  recallAt3: number;
  recallAt5: number;
  mrr: number;
  abstentionAccuracy: number;
  falseRefusalRate: number;
}

/** 1-based rank of the first retrieved chunk that belongs to an expected page, or null. */
export function firstGoldRank(outcome: CaseOutcome): number | null {
  const index = outcome.rankedSourceIds.findIndex((id) => outcome.expectedSourceIds.includes(id));
  return index === -1 ? null : index + 1;
}

const ratio = (num: number, den: number): number => (den === 0 ? 0 : num / den);
const round = (value: number): number => Math.round(value * 1e4) / 1e4;

export function computeMetrics(
  outcomes: readonly CaseOutcome[],
  minScore: number,
): RetrievalMetrics {
  const answerable = outcomes.filter((o) => o.answerable);
  const unanswerable = outcomes.filter((o) => !o.answerable);
  const ranks = answerable.map(firstGoldRank);
  const hitsWithin = (k: number) => ranks.filter((r) => r !== null && r <= k).length;
  const reciprocal = ranks.reduce<number>((sum, r) => sum + (r === null ? 0 : 1 / r), 0);

  return {
    answerableCases: answerable.length,
    unanswerableCases: unanswerable.length,
    recallAt3: round(ratio(hitsWithin(3), answerable.length)),
    recallAt5: round(ratio(hitsWithin(5), answerable.length)),
    mrr: round(ratio(reciprocal, answerable.length)),
    abstentionAccuracy: round(
      ratio(unanswerable.filter((o) => o.topScore < minScore).length, unanswerable.length),
    ),
    falseRefusalRate: round(
      ratio(answerable.filter((o) => o.topScore < minScore).length, answerable.length),
    ),
  };
}

export interface ThresholdCheck {
  name: string;
  actual: number;
  limit: number;
  comparator: '>=' | '<=';
  passed: boolean;
}

export function checkThresholds(metrics: RetrievalMetrics, t: Thresholds): ThresholdCheck[] {
  const atLeast = (name: string, actual: number, limit: number): ThresholdCheck => ({
    name,
    actual,
    limit,
    comparator: '>=',
    passed: actual >= limit,
  });
  return [
    atLeast('recall@3', metrics.recallAt3, t.minRecallAt3),
    atLeast('recall@5', metrics.recallAt5, t.minRecallAt5),
    atLeast('MRR', metrics.mrr, t.minMrr),
    atLeast('abstention accuracy', metrics.abstentionAccuracy, t.minAbstentionAccuracy),
    {
      name: 'false refusal rate',
      actual: metrics.falseRefusalRate,
      limit: t.maxFalseRefusalRate,
      comparator: '<=',
      passed: metrics.falseRefusalRate <= t.maxFalseRefusalRate,
    },
  ];
}

export interface ScoreSweepPoint {
  minScore: number;
  abstentionAccuracy: number;
  falseRefusalRate: number;
}

/** Sweeps candidate gate values so RETRIEVAL_MIN_SCORE is calibrated, not guessed (ADR-0002). */
export function sweepMinScore(
  outcomes: readonly CaseOutcome[],
  candidates: readonly number[],
): ScoreSweepPoint[] {
  return candidates.map((minScore) => {
    const m = computeMetrics(outcomes, minScore);
    return {
      minScore,
      abstentionAccuracy: m.abstentionAccuracy,
      falseRefusalRate: m.falseRefusalRate,
    };
  });
}
