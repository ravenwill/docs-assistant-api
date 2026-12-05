/**
 * Summarises the usage log (cost per question, p50/p95 latency) for a period.
 *   npm run usage:summary
 *   npm run usage:summary -- --since 2026-12-01 --until 2026-12-08 [--file data/usage.jsonl]
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from '../src/config/env.schema.js';
import { parseUsageLog, summarize } from '../src/usage/summary.js';

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const config = parseEnv(process.env);
const file = path.resolve(option('file') ?? config.USAGE_LOG_FILE);
if (!existsSync(file)) {
  process.stderr.write(`no usage log at ${file}; ask a question first or set USAGE_LOG_FILE\n`);
  process.exit(1);
}

const since = option('since');
const until = option('until');
const summary = summarize(parseUsageLog(readFileSync(file, 'utf8')), {
  ...(since === undefined ? {} : { since }),
  ...(until === undefined ? {} : { until }),
});

const usd = (n: number) => `$${n.toFixed(6)}`;
process.stdout.write(
  [
    `period:               ${since ?? 'start'} to ${until ?? 'now'}`,
    `questions:            ${summary.questions} (${
      Object.entries(summary.byOutcome)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ') || 'none'
    })`,
    `tokens in / out:      ${summary.inputTokens} / ${summary.outputTokens}`,
    `total cost (est.):    ${usd(summary.totalCostUsd)}${summary.costUnknown > 0 ? ` (${summary.costUnknown} without a price)` : ''}`,
    `cost per question:    ${usd(summary.avgCostPerQuestionUsd)}`,
    `latency p50 / p95:    ${summary.latencyMs.p50} ms / ${summary.latencyMs.p95} ms`,
    `first token p50/p95:  ${summary.timeToFirstTokenMs.p50} ms / ${summary.timeToFirstTokenMs.p95} ms`,
    '',
  ].join('\n'),
);
