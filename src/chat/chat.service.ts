import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { RetrievalService } from '../retrieval/retrieval.service.js';
import type { ChatMessage } from './chat.schema.js';
import { buildRetrievalQuery } from './query-builder.js';
import { REFUSAL_TEXT } from './refusal.js';
import type { RetrievalSource, SseEvent } from './sse-events.js';
import { makeSnippet } from './snippet.js';

export interface ChatStreamInput {
  messages: readonly ChatMessage[];
  requestId: string;
  signal: AbortSignal;
}

/**
 * M2: retrieval preview. Real BM25 retrieval and the threshold gate, but no model: the answer
 * lists the retrieved passages. The grounded generation replaces the preview in M3.
 */
@Injectable()
export class ChatService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly retrieval: RetrievalService,
  ) {}

  // eslint-disable-next-line @typescript-eslint/require-await -- keeps the generator shape of the real pipeline
  async *stream(input: ChatStreamInput): AsyncGenerator<SseEvent> {
    const startedAt = this.clock.now();
    const query = buildRetrievalQuery(input.messages);
    const result = this.retrieval.search(query, this.config.RETRIEVAL_TOP_K);
    const refused = result.hits.length === 0 || result.topScore < this.config.RETRIEVAL_MIN_SCORE;
    const sources: RetrievalSource[] = refused
      ? []
      : result.hits.map((hit, i) => ({
          index: i + 1,
          sourceId: hit.chunk.sourceId,
          chunkId: hit.chunk.id,
          title: hit.chunk.title,
          heading: hit.chunk.heading,
          url: hit.chunk.url,
          score: hit.score,
        }));
    const model = refused ? 'none' : this.config.CLAUDE_MODEL;

    yield {
      event: 'meta',
      data: {
        requestId: input.requestId,
        model,
        retrieval: {
          query,
          topK: this.config.RETRIEVAL_TOP_K,
          retrievalMs: result.retrievalMs,
          topScore: result.topScore,
          minScore: this.config.RETRIEVAL_MIN_SCORE,
          sources,
        },
      },
    };

    const usage = (): SseEvent => ({
      event: 'usage',
      data: {
        model,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        costEstimated: true,
        pricingVersion: null,
        latencyMs: this.clock.now() - startedAt,
        timeToFirstTokenMs: null,
      },
    });

    if (refused) {
      yield { event: 'delta', data: { text: REFUSAL_TEXT } };
      yield usage();
      yield {
        event: 'done',
        data: {
          requestId: input.requestId,
          finishReason: 'refused',
          refusalReason: 'no_sources',
          citedSourceIds: [],
        },
      };
      return;
    }

    yield { event: 'delta', data: { text: 'Most relevant documentation passages:\n\n' } };
    for (const source of sources) {
      yield {
        event: 'delta',
        data: { text: `- ${source.heading} [${source.index}]\n` },
      };
    }
    const cited = new Map<string, true>();
    for (const [i, source] of sources.entries()) {
      const hit = result.hits[i];
      if (!hit) continue;
      cited.set(source.sourceId, true);
      yield {
        event: 'citation',
        data: {
          index: source.index,
          sourceId: source.sourceId,
          chunkId: source.chunkId,
          title: source.title,
          heading: source.heading,
          url: source.url,
          snippet: makeSnippet(hit.chunk.text),
        },
      };
    }
    yield usage();
    yield {
      event: 'done',
      data: {
        requestId: input.requestId,
        finishReason: 'answered',
        refusalReason: null,
        citedSourceIds: [...cited.keys()],
      },
    };
  }
}
