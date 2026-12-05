/**
 * Builds corpus/chunks.json and corpus/manifest.json from the vendored pages.
 *
 *   npm run corpus:build            offline, deterministic (what CI re-runs and diffs)
 *   npm run corpus:build -- --fetch re-download the pages from the pinned upstream commit first
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  allowlistSchema,
  buildCorpus,
  pagesFileSchema,
  type RawPage,
} from '../src/retrieval/corpus-builder.js';

const root = process.cwd();
const corpusDir = path.join(root, 'corpus');
const pagesDir = path.join(corpusDir, 'nestjs-docs');

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

async function download(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} failed with ${response.status}`);
  return (await response.text()).replace(/\r\n?/g, '\n');
}

async function main(): Promise<void> {
  const pagesFile = pagesFileSchema.parse(readJson(path.join(corpusDir, 'pages.json')));
  const allowlist = allowlistSchema.parse(
    readJson(path.join(corpusDir, 'injection-allowlist.json')),
  );
  const maxChars = Number(process.env['CHUNK_MAX_CHARS'] ?? 1500);
  const { repo, commit, contentDir } = pagesFile.upstream;
  const rawBase = `${repo.replace('github.com', 'raw.githubusercontent.com')}/${commit}`;

  if (process.argv.includes('--fetch')) {
    for (const id of pagesFile.pages) {
      const target = path.join(pagesDir, `${id}.md`);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, await download(`${rawBase}/${contentDir}/${id}.md`), 'utf8');
    }
    writeFileSync(
      path.join(corpusDir, 'LICENSE-nestjs-docs.txt'),
      await download(`${rawBase}/LICENSE`),
      'utf8',
    );
    process.stdout.write(`fetched ${pagesFile.pages.length} pages at ${commit}\n`);
  }

  const pages: RawPage[] = pagesFile.pages.map((id) => ({
    sourceId: id,
    markdown: readFileSync(path.join(pagesDir, `${id}.md`), 'utf8'),
  }));

  const { chunks, manifest, report } = buildCorpus(pagesFile, pages, { maxChars, allowlist });

  if (report.violations.length > 0 || report.chunksWithoutUrl > 0) {
    for (const v of report.violations) {
      process.stderr.write(`injection pattern "${v.pattern}" in chunk ${v.chunkId}\n`);
    }
    process.stderr.write(
      'corpus build failed: review the pages, then fix the text or add a reviewed entry to corpus/injection-allowlist.json\n',
    );
    process.exit(1);
  }

  writeFileSync(
    path.join(corpusDir, 'chunks.json'),
    `${JSON.stringify(chunks, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(
    path.join(corpusDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  const { chars } = report;
  process.stdout.write(
    [
      `documents: ${report.documents}`,
      `sections:  ${report.sections}`,
      `chunks:    ${report.chunks}`,
      `chunk size (chars): min ${chars.min}, p50 ${chars.p50}, p90 ${chars.p90}, max ${chars.max}`,
      `chunks without source link: ${report.chunksWithoutUrl}`,
      '',
    ].join('\n'),
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
