import { z } from 'zod';
import { findInjectionPatterns } from '../guardrails/injection-patterns.js';
import { chunkDocument } from './chunker.js';
import { cleanMarkdown } from './markdown-cleaner.js';
import type { Chunk, Manifest } from './types.js';

export const pagesFileSchema = z.strictObject({
  name: z.string().min(1),
  title: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.url(),
  attribution: z.string().min(1),
  upstream: z.strictObject({
    repo: z.url(),
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    contentDir: z.string().min(1),
    siteUrl: z.url(),
  }),
  retrievedAt: z.iso.datetime(),
  pages: z.array(z.string().regex(/^[a-z0-9][a-z0-9/_-]*$/)).min(1),
});
export type PagesFile = z.infer<typeof pagesFileSchema>;

export const allowlistSchema = z.array(
  z.strictObject({
    sourceId: z.string().min(1),
    pattern: z.string().min(1),
    reason: z.string().min(10),
  }),
);
export type InjectionAllowlist = z.infer<typeof allowlistSchema>;

export interface RawPage {
  sourceId: string;
  markdown: string;
}

export interface InjectionViolation {
  chunkId: string;
  pattern: string;
}

export interface BuildReport {
  documents: number;
  sections: number;
  chunks: number;
  chars: { min: number; p50: number; p90: number; max: number };
  chunksWithoutUrl: number;
  violations: InjectionViolation[];
}

export interface BuiltCorpus {
  chunks: Chunk[];
  manifest: Manifest;
  report: BuildReport;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index] ?? 0;
}

/** Deterministic: the same pages and options always give byte-identical chunks and manifest. */
export function buildCorpus(
  pagesFile: PagesFile,
  pages: readonly RawPage[],
  options: { maxChars: number; allowlist: InjectionAllowlist },
): BuiltCorpus {
  const chunks: Chunk[] = [];
  const sources: Manifest['sources'] = [];
  const violations: InjectionViolation[] = [];
  let sections = 0;

  for (const page of [...pages].sort((a, b) => a.sourceId.localeCompare(b.sourceId))) {
    const url = `${pagesFile.upstream.siteUrl.replace(/\/$/, '')}/${page.sourceId}`;
    const fallbackTitle = page.sourceId.split('/').at(-1) ?? page.sourceId;
    const doc = chunkDocument({
      sourceId: page.sourceId,
      url,
      markdown: cleanMarkdown(page.markdown),
      fallbackTitle,
      maxChars: options.maxChars,
    });
    sections += doc.sectionCount;
    chunks.push(...doc.chunks);
    sources.push({ id: page.sourceId, title: doc.title, url, chunkCount: doc.chunks.length });
    for (const chunk of doc.chunks) {
      for (const pattern of findInjectionPatterns(`${chunk.heading}\n${chunk.text}`)) {
        const allowed = options.allowlist.some(
          (entry) => entry.sourceId === page.sourceId && entry.pattern === pattern,
        );
        if (!allowed) violations.push({ chunkId: chunk.id, pattern });
      }
    }
  }

  const lengths = chunks.map((c) => c.text.length).sort((a, b) => a - b);
  const manifest: Manifest = {
    name: pagesFile.name,
    title: pagesFile.title,
    license: pagesFile.license,
    licenseUrl: pagesFile.licenseUrl,
    attribution: pagesFile.attribution,
    upstreamUrl: pagesFile.upstream.repo,
    upstreamCommit: pagesFile.upstream.commit,
    // The retrieval date comes from pages.json, not the clock, so rebuilding is byte-identical.
    builtAt: pagesFile.retrievedAt,
    documents: sources.length,
    chunks: chunks.length,
    chunkMaxChars: options.maxChars,
    sources,
  };

  return {
    chunks,
    manifest,
    report: {
      documents: sources.length,
      sections,
      chunks: chunks.length,
      chars: {
        min: lengths[0] ?? 0,
        p50: percentile(lengths, 50),
        p90: percentile(lengths, 90),
        max: lengths.at(-1) ?? 0,
      },
      chunksWithoutUrl: chunks.filter((c) => !c.url).length,
      violations,
    },
  };
}
