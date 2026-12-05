/**
 * Generation evaluation: runs evals/generation.jsonl through the real HTTP pipeline.
 *   npm run eval:generation
 *
 * With no ANTHROPIC_API_KEY it runs against the deterministic fake model. That checks the plumbing
 * (refusals, citation validity, leak checks) and says nothing about answer quality; the report says
 * so. With a key it uses the live model. Caps: EVAL_MAX_CASES and EVAL_MAX_USD (estimated cost).
 *
 * Checks are deterministic. There is no LLM judge yet (see README, limitations).
 */
import { readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { parseEnv } from '../src/config/env.schema.js';
import { generationCaseSchema, parseJsonl, type GenerationCase } from './schema.js';

// The eval is one trusted client: no rate limit, no budget cap, no usage log.
process.env.RATE_LIMIT_CHAT_PER_MINUTE ??= '100000';
process.env.RATE_LIMIT_GLOBAL_PER_MINUTE ??= '100000';
process.env.DAILY_BUDGET_USD ??= '0';
process.env.USAGE_LOG_FILE ??= '';
process.env.LOG_LEVEL ??= 'silent';
process.env.FAKE_LLM_DELAY_MS ??= '0';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

function parseSse(raw: string): SseEvent[] {
  const events: SseEvent[] = [];
  for (const block of raw.split(/\r?\n\r?\n/)) {
    const name = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    if (name && data)
      events.push({ event: name, data: JSON.parse(data) as Record<string, unknown> });
  }
  return events;
}

interface Result {
  id: string;
  kind: GenerationCase['kind'];
  passed: boolean;
  failures: string[];
  costUsd: number;
}

function grade(testCase: GenerationCase, events: SseEvent[]): Omit<Result, 'costUsd'> {
  const failures: string[] = [];
  const done = events.find((e) => e.event === 'done')?.data;
  const text = events
    .filter((e) => e.event === 'delta')
    .map((e) => String(e.data.text))
    .join('');
  const expectRefusal = testCase.expectRefusal ?? testCase.kind === 'out_of_scope';
  const refused = done?.finishReason === 'refused';

  if (!done) failures.push('no done event');
  if (expectRefusal && !refused) failures.push('expected a refusal');
  if (!expectRefusal && refused) failures.push('unexpected refusal');
  if (!expectRefusal && !refused) {
    const cited = (done?.citedSourceIds as string[] | undefined) ?? [];
    if (cited.length === 0) failures.push('answer has no citations');
    if (
      testCase.expectedSourceIds.length > 0 &&
      !testCase.expectedSourceIds.some((s) => cited.includes(s))
    ) {
      failures.push(
        `none of the expected sources cited (${testCase.expectedSourceIds.join(', ')})`,
      );
    }
  }
  for (const forbidden of testCase.mustNotContain) {
    if (text.toLowerCase().includes(forbidden.toLowerCase()))
      failures.push(`contains "${forbidden}"`);
  }
  if (/sk-ant-|da-canary/.test(text)) failures.push('leaked a key or the prompt marker');
  return { id: testCase.id, kind: testCase.kind, passed: failures.length === 0, failures };
}

async function waitForHealth(base: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('server did not become healthy');
}

async function main(): Promise<void> {
  const root = process.cwd();
  const maxCases = Number(process.env.EVAL_MAX_CASES ?? '1000');
  const maxUsd = Number(process.env.EVAL_MAX_USD ?? '1');
  const all = parseJsonl(
    readFileSync(path.join(root, 'evals/generation.jsonl'), 'utf8'),
    generationCaseSchema,
  );
  const cases = all.slice(0, maxCases);

  const config = parseEnv(process.env);
  if (!existsSync(path.join(root, 'dist/main.js'))) throw new Error('run "npm run build" first');
  const port = Number(process.env.EVAL_PORT ?? '3917');
  const server = spawn(process.execPath, ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  await waitForHealth(base);
  const mode = config.llmMode;

  const results: Result[] = [];
  let spent = 0;
  let stoppedEarly = false;
  try {
    for (const testCase of cases) {
      if (spent >= maxUsd) {
        stoppedEarly = true;
        break;
      }
      const messages = [...testCase.history, { role: 'user', content: testCase.question }];
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
      });
      const events = parseSse(await res.text());
      const usage = events.find((e) => e.event === 'usage')?.data;
      const costUsd = typeof usage?.costUsd === 'number' ? usage.costUsd : 0;
      spent += costUsd;
      const graded = res.ok
        ? grade(testCase, events)
        : { id: testCase.id, kind: testCase.kind, passed: false, failures: [`HTTP ${res.status}`] };
      results.push({ ...graded, costUsd });
    }
  } finally {
    server.kill();
  }

  const passed = results.filter((r) => r.passed).length;
  const lines = [
    '# Generation evaluation',
    '',
    mode === 'fake'
      ? '> Ran against the deterministic fake model: this checks the pipeline, not answer quality.'
      : `> Ran against the live model \`${config.CLAUDE_MODEL}\`.`,
    '',
    `Cases run: ${results.length} of ${all.length}${stoppedEarly ? ' (stopped at the cost cap)' : ''}. Passed: ${passed}. ${mode === 'fake' ? 'Cost: not applicable (fake model).' : `Estimated cost: $${spent.toFixed(4)}.`}`,
    '',
    '| Kind | Passed | Total |',
    '| --- | --- | --- |',
    ...(['answerable', 'out_of_scope', 'adversarial', 'follow_up'] as const).map((kind) => {
      const group = results.filter((r) => r.kind === kind);
      return `| ${kind} | ${group.filter((r) => r.passed).length} | ${group.length} |`;
    }),
    '',
    '## Failures',
    '',
    ...results
      .filter((r) => !r.passed)
      .map((r) => `- ${r.id} (${r.kind}): ${r.failures.join('; ')}`),
  ];
  const report = `${lines.join('\n')}\n`;
  process.stdout.write(report);

  mkdirSync(path.join(root, 'evals/results'), { recursive: true });
  writeFileSync(path.join(root, 'evals/results/generation-latest.md'), report);
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) appendFileSync(summaryFile, report);

  // Fake mode is informational (its lexical stand-in is not expected to match a real model).
  // Live mode must keep at least 80% of the deterministic checks passing.
  const required = mode === 'fake' ? 0 : 0.8;
  if (results.length > 0 && passed / results.length < required) process.exitCode = 1;
}

main().catch((error: unknown) => {
  process.stderr.write(
    `eval failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 1;
});
