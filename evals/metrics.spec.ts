import { readFileSync } from 'node:fs';
import {
  checkThresholds,
  computeMetrics,
  firstGoldRank,
  sweepMinScore,
  type CaseOutcome,
} from './metrics.js';
import {
  generationCaseSchema,
  parseJsonl,
  retrievalCaseSchema,
  thresholdsSchema,
} from './schema.js';
import { loadCorpus } from '../src/retrieval/corpus-loader.js';

const outcome = (o: Partial<CaseOutcome> & { id: string }): CaseOutcome => ({
  answerable: true,
  expectedSourceIds: ['a'],
  rankedSourceIds: [],
  topScore: 10,
  ...o,
});

describe('retrieval metrics', () => {
  const outcomes: CaseOutcome[] = [
    outcome({ id: 'r1', rankedSourceIds: ['a', 'b'], topScore: 12 }),
    outcome({ id: 'r2', rankedSourceIds: ['b', 'c', 'a'], topScore: 9 }),
    outcome({ id: 'r3', rankedSourceIds: ['b', 'c', 'd', 'e', 'f', 'a'], topScore: 8 }),
    outcome({ id: 'r4', rankedSourceIds: ['b'], topScore: 3 }),
    outcome({
      id: 'o1',
      answerable: false,
      expectedSourceIds: [],
      rankedSourceIds: ['b'],
      topScore: 2,
    }),
    outcome({
      id: 'o2',
      answerable: false,
      expectedSourceIds: [],
      rankedSourceIds: ['b'],
      topScore: 11,
    }),
  ];

  it('finds the rank of the first gold chunk', () => {
    expect(outcomes.map(firstGoldRank)).toEqual([1, 3, 6, null, null, null]);
  });

  it('computes recall, MRR, abstention and false refusal', () => {
    const m = computeMetrics(outcomes, 5);
    expect(m.answerableCases).toBe(4);
    expect(m.unanswerableCases).toBe(2);
    expect(m.recallAt3).toBe(0.5);
    expect(m.recallAt5).toBe(0.5);
    expect(m.mrr).toBe(Math.round(((1 + 1 / 3 + 1 / 6) / 4) * 1e4) / 1e4);
    expect(m.abstentionAccuracy).toBe(0.5);
    expect(m.falseRefusalRate).toBe(0.25);
  });

  it('returns zeros instead of NaN for empty groups', () => {
    const m = computeMetrics([], 5);
    expect(m).toMatchObject({ recallAt3: 0, mrr: 0, abstentionAccuracy: 0, falseRefusalRate: 0 });
  });

  it('flags a regression against thresholds', () => {
    const m = computeMetrics(outcomes, 5);
    const ok = thresholdsSchema.parse({
      minRecallAt3: 0.5,
      minRecallAt5: 0.5,
      minMrr: 0.3,
      minAbstentionAccuracy: 0.5,
      maxFalseRefusalRate: 0.25,
    });
    expect(checkThresholds(m, ok).every((c) => c.passed)).toBe(true);
    const strict = { ...ok, minRecallAt5: 0.9, maxFalseRefusalRate: 0.1 };
    expect(
      checkThresholds(m, strict)
        .filter((c) => !c.passed)
        .map((c) => c.name),
    ).toEqual(['recall@5', 'false refusal rate']);
  });

  it('sweeps candidate gate values', () => {
    const sweep = sweepMinScore(outcomes, [1, 5, 12]);
    expect(sweep.map((p) => p.minScore)).toEqual([1, 5, 12]);
    expect(sweep[2]?.falseRefusalRate).toBeGreaterThan(sweep[0]?.falseRefusalRate ?? 1);
  });
});

describe('evaluation datasets', () => {
  const corpus = loadCorpus('./corpus');
  const sourceIds = new Set(corpus.manifest.sources.map((s) => s.id));
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

  it('retrieval.jsonl is valid, has the required mix and only references pages in the corpus', () => {
    const cases = parseJsonl(read('./retrieval.jsonl'), retrievalCaseSchema);
    expect(cases.length).toBeGreaterThanOrEqual(40);
    expect(cases.filter((c) => !c.answerable).length).toBeGreaterThanOrEqual(10);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) {
      for (const id of c.expectedSourceIds) expect(sourceIds.has(id), `${c.id}: ${id}`).toBe(true);
    }
  });

  it('generation.jsonl is valid and references pages in the corpus', () => {
    const cases = parseJsonl(read('./generation.jsonl'), generationCaseSchema);
    expect(cases.length).toBeGreaterThanOrEqual(30);
    for (const kind of ['answerable', 'out_of_scope', 'adversarial', 'follow_up'] as const) {
      expect(
        cases.some((c) => c.kind === kind),
        kind,
      ).toBe(true);
    }
    for (const c of cases) {
      for (const id of c.expectedSourceIds) expect(sourceIds.has(id), `${c.id}: ${id}`).toBe(true);
    }
  });
});
