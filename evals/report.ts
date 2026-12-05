import type { RetrievalCase } from './schema.js';
import type { CaseOutcome, RetrievalMetrics, ScoreSweepPoint, ThresholdCheck } from './metrics.js';
import { firstGoldRank } from './metrics.js';

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;

export interface RetrievalReportInput {
  corpusCommit: string;
  chunks: number;
  topK: number;
  minScore: number;
  metrics: RetrievalMetrics;
  checks: ThresholdCheck[];
  outcomes: readonly CaseOutcome[];
  cases: readonly RetrievalCase[];
  sweep: readonly ScoreSweepPoint[];
}

export function renderRetrievalReport(r: RetrievalReportInput): string {
  const lines: string[] = [
    '# Retrieval evaluation',
    '',
    `Corpus: NestJS docs at \`${r.corpusCommit.slice(0, 12)}\`, ${r.chunks} chunks. Retriever: BM25, top-k ${r.topK}, gate \`RETRIEVAL_MIN_SCORE\` ${r.minScore}.`,
    `Cases: ${r.metrics.answerableCases} answerable, ${r.metrics.unanswerableCases} unanswerable.`,
    '',
    '| Metric | Value | Threshold | Status |',
    '|---|---|---|---|',
    ...r.checks.map(
      (c) =>
        `| ${c.name} | ${c.name === 'MRR' ? c.actual.toFixed(3) : pct(c.actual)} | ${c.comparator} ${c.name === 'MRR' ? c.limit.toFixed(3) : pct(c.limit)} | ${c.passed ? 'pass' : '**FAIL**'} |`,
    ),
    '',
  ];

  const misses = r.outcomes.filter((o) => {
    if (o.answerable) return firstGoldRank(o) === null || firstGoldRank(o)! > 5;
    return o.topScore >= r.minScore;
  });
  lines.push('## Cases to look at', '');
  if (misses.length === 0) {
    lines.push('None.', '');
  } else {
    lines.push('| Case | Kind | Question | Detail |', '|---|---|---|---|');
    for (const o of misses) {
      const question = r.cases.find((c) => c.id === o.id)?.question ?? '';
      const detail = o.answerable
        ? `gold rank ${firstGoldRank(o) ?? 'none'} in top ${o.rankedSourceIds.length}; top: ${[...new Set(o.rankedSourceIds)].slice(0, 3).join(', ')}`
        : `top score ${o.topScore} is above the gate; top: ${[...new Set(o.rankedSourceIds)].slice(0, 2).join(', ')}`;
      lines.push(
        `| ${o.id} | ${o.answerable ? 'missed' : 'not refused'} | ${question} | ${detail} |`,
      );
    }
    lines.push('');
  }

  lines.push(
    '## Gate calibration',
    '',
    'Abstention accuracy and false refusal rate for candidate `RETRIEVAL_MIN_SCORE` values.',
    '',
    '| Min score | Abstention accuracy | False refusal rate |',
    '|---|---|---|',
    ...r.sweep.map(
      (p) => `| ${p.minScore} | ${pct(p.abstentionAccuracy)} | ${pct(p.falseRefusalRate)} |`,
    ),
    '',
  );
  return lines.join('\n');
}
