/**
 * Retrieval evaluation (no model, no key, deterministic).
 *   npm run eval:retrieval                 compare with evals/thresholds.json, exit 1 on regression
 *   npm run eval:retrieval -- --update-results   also rewrite evals/results/retrieval-latest.{json,md}
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from '../src/config/env.schema.js';
import { Bm25Retriever } from '../src/retrieval/bm25.js';
import { loadCorpus } from '../src/retrieval/corpus-loader.js';
import { checkThresholds, computeMetrics, sweepMinScore, type CaseOutcome } from './metrics.js';
import { renderRetrievalReport } from './report.js';
import { parseJsonl, retrievalCaseSchema, thresholdsSchema } from './schema.js';

const root = process.cwd();
const config = parseEnv(process.env);
const corpus = loadCorpus(path.resolve(root, config.CORPUS_DIR));
const retriever = new Bm25Retriever(corpus.chunks);

const cases = parseJsonl(
  readFileSync(path.join(root, 'evals/retrieval.jsonl'), 'utf8'),
  retrievalCaseSchema,
);
const thresholds = thresholdsSchema.parse(
  JSON.parse(readFileSync(path.join(root, 'evals/thresholds.json'), 'utf8')) as unknown,
);

const fetchK = Math.max(config.RETRIEVAL_TOP_K, 5);
const outcomes: CaseOutcome[] = cases.map((c) => {
  const { hits, topScore } = retriever.search(c.question, fetchK);
  return {
    id: c.id,
    answerable: c.answerable,
    expectedSourceIds: c.expectedSourceIds,
    rankedSourceIds: hits.map((h) => h.chunk.sourceId),
    topScore,
  };
});

const metrics = computeMetrics(outcomes, config.RETRIEVAL_MIN_SCORE);
const checks = checkThresholds(metrics, thresholds);
const sweep = sweepMinScore(outcomes, [1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10, 12, 14]);
const report = renderRetrievalReport({
  corpusCommit: corpus.manifest.upstreamCommit,
  chunks: corpus.chunks.length,
  topK: config.RETRIEVAL_TOP_K,
  minScore: config.RETRIEVAL_MIN_SCORE,
  metrics,
  checks,
  outcomes,
  cases,
  sweep,
});

process.stdout.write(`${report}\n`);

if (process.argv.includes('--update-results')) {
  const dir = path.join(root, 'evals/results');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, 'retrieval-latest.json'),
    `${JSON.stringify({ corpusCommit: corpus.manifest.upstreamCommit, topK: config.RETRIEVAL_TOP_K, minScore: config.RETRIEVAL_MIN_SCORE, metrics }, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(path.join(dir, 'retrieval-latest.md'), `${report}\n`, 'utf8');
}

const summaryFile = process.env['GITHUB_STEP_SUMMARY'];
if (summaryFile) appendFileSync(summaryFile, `${report}\n`);
const reportFile = process.env['EVAL_REPORT_FILE'];
if (reportFile) writeFileSync(reportFile, `${report}\n`, 'utf8');

const failed = checks.filter((c) => !c.passed);
if (failed.length > 0) {
  process.stderr.write(`retrieval eval failed: ${failed.map((c) => c.name).join(', ')}\n`);
  process.exit(1);
}
