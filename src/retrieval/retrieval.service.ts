import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AppError } from '../common/errors.js';
import { CLOCK, type Clock } from '../common/clock.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { Bm25Retriever } from './bm25.js';
import { loadCorpus } from './corpus-loader.js';
import { interleaveHits } from '../chat/query-builder.js';
import type { Manifest, ScoredChunk } from './types.js';

export interface RetrievalOutcome {
  hits: ScoredChunk[];
  topScore: number;
  retrievalMs: number;
}

@Injectable()
export class RetrievalService implements OnModuleInit {
  private readonly logger = new Logger(RetrievalService.name);
  private retriever: Bm25Retriever | undefined;
  private corpusManifest: Manifest | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    try {
      const startedAt = this.clock.now();
      const corpus = loadCorpus(this.config.CORPUS_DIR);
      this.retriever = new Bm25Retriever(corpus.chunks);
      this.corpusManifest = corpus.manifest;
      this.logger.log({
        msg: 'corpus index built',
        documents: corpus.manifest.documents,
        chunks: corpus.chunks.length,
        buildMs: this.clock.now() - startedAt,
      });
    } catch (error) {
      // The app still starts so /api/health can report `degraded` (contract section 3).
      this.logger.error({
        msg: 'corpus could not be loaded',
        detail: error instanceof Error ? error.message : 'unknown error',
      });
    }
  }

  get isLoaded(): boolean {
    return this.retriever !== undefined;
  }

  get manifest(): Manifest | undefined {
    return this.corpusManifest;
  }

  search(query: string, k: number = this.config.RETRIEVAL_TOP_K): RetrievalOutcome {
    if (!this.retriever) throw new AppError('internal_error');
    const startedAt = this.clock.now();
    const { hits, topScore } = this.retriever.search(query, k);
    return { hits, topScore, retrievalMs: this.clock.now() - startedAt };
  }

  /**
   * Retrieval for a conversation. For a follow-up the combined query (with the previous question)
   * keeps the context, but the earlier topic can drown a short new one ("what about pipes?"), so
   * the short question is also searched alone and the two rankings are interleaved. The short
   * search only counts when it clears the score gate by itself.
   */
  searchConversation(
    standalone: string,
    combined: string,
    k: number = this.config.RETRIEVAL_TOP_K,
  ): RetrievalOutcome {
    const withContext = this.search(combined, k);
    if (standalone === combined) return withContext;
    const alone = this.search(standalone, k);
    if (alone.topScore < this.config.RETRIEVAL_MIN_SCORE) return withContext;
    return {
      hits: interleaveHits(alone.hits, withContext.hits, k),
      topScore: Math.max(alone.topScore, withContext.topScore),
      retrievalMs: alone.retrievalMs + withContext.retrievalMs,
    };
  }
}
