import { z } from 'zod';

export const chunkSchema = z.strictObject({
  id: z.string().min(1),
  sourceId: z.string().min(1),
  title: z.string().min(1),
  /** Heading path such as `Custom providers > Factory providers: useFactory`. */
  heading: z.string().min(1),
  url: z.url(),
  ordinal: z.number().int().min(0),
  text: z.string().min(1),
});

export const sourceSummarySchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  url: z.url(),
  chunkCount: z.number().int().min(1),
});

export const manifestSchema = z.strictObject({
  name: z.string().min(1),
  title: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.url(),
  attribution: z.string().min(1),
  upstreamUrl: z.url(),
  upstreamCommit: z.string().regex(/^[0-9a-f]{40}$/),
  builtAt: z.iso.datetime(),
  documents: z.number().int().min(1),
  chunks: z.number().int().min(1),
  chunkMaxChars: z.number().int().positive(),
  sources: z.array(sourceSummarySchema),
});

export type Chunk = z.infer<typeof chunkSchema>;
export type Manifest = z.infer<typeof manifestSchema>;
export type SourceSummary = z.infer<typeof sourceSummarySchema>;

export interface ScoredChunk {
  chunk: Chunk;
  score: number;
}

export interface SearchResult {
  hits: ScoredChunk[];
  /** Score of the best hit, 0 when nothing matched. */
  topScore: number;
}

/** Seam for a future hybrid or embedding retriever (ADR-0002). */
export interface Retriever {
  search(query: string, k: number): SearchResult;
}
