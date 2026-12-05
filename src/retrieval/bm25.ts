import { tokenize } from './tokenizer.js';
import type { Chunk, Retriever, ScoredChunk, SearchResult } from './types.js';

export interface Bm25Options {
  k1: number;
  b: number;
  /** How many times heading-path terms are counted in addition to the body (heading boost). */
  headingRepeat: number;
}

export const DEFAULT_BM25: Bm25Options = { k1: 1.2, b: 0.75, headingRepeat: 2 };

interface IndexedDocument {
  chunk: Chunk;
  length: number;
  termFrequency: Map<string, number>;
}

/** Okapi BM25 over chunk text plus heading path. Pure and deterministic. */
export class Bm25Retriever implements Retriever {
  private readonly documents: IndexedDocument[] = [];
  private readonly documentFrequency = new Map<string, number>();
  private readonly averageLength: number;

  constructor(
    chunks: readonly Chunk[],
    private readonly options: Bm25Options = DEFAULT_BM25,
  ) {
    let totalLength = 0;
    for (const chunk of chunks) {
      const headingTokens = tokenize(chunk.heading);
      const tokens = tokenize(chunk.text);
      for (let i = 0; i < options.headingRepeat; i++) tokens.push(...headingTokens);
      const termFrequency = new Map<string, number>();
      for (const token of tokens) termFrequency.set(token, (termFrequency.get(token) ?? 0) + 1);
      for (const term of termFrequency.keys()) {
        this.documentFrequency.set(term, (this.documentFrequency.get(term) ?? 0) + 1);
      }
      this.documents.push({ chunk, length: tokens.length, termFrequency });
      totalLength += tokens.length;
    }
    this.averageLength = chunks.length > 0 ? totalLength / chunks.length : 0;
  }

  get size(): number {
    return this.documents.length;
  }

  search(query: string, k: number): SearchResult {
    const terms = [...new Set(tokenize(query))];
    const total = this.documents.length;
    const scored: ScoredChunk[] = [];
    for (const doc of this.documents) {
      let score = 0;
      for (const term of terms) {
        const tf = doc.termFrequency.get(term);
        if (tf === undefined) continue;
        const df = this.documentFrequency.get(term) ?? 0;
        const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
        const norm = 1 - this.options.b + (this.options.b * doc.length) / this.averageLength;
        score += (idf * tf * (this.options.k1 + 1)) / (tf + this.options.k1 * norm);
      }
      if (score > 0) scored.push({ chunk: doc.chunk, score: Math.round(score * 1e4) / 1e4 });
    }
    // Ties break on chunk id so results are stable across runs and platforms.
    scored.sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id));
    const hits = scored.slice(0, k);
    return { hits, topScore: hits[0]?.score ?? 0 };
  }
}
