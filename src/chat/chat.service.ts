import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import type { ChatMessage } from './chat.schema.js';
import type { SseEvent } from './sse-events.js';

export interface ChatStreamInput {
  messages: readonly ChatMessage[];
  requestId: string;
  signal: AbortSignal;
}

const STUB_SOURCES = [
  {
    index: 1,
    sourceId: 'stub/getting-started',
    chunkId: 'stub/getting-started#0',
    title: 'Getting started (stub)',
    heading: 'Getting started (stub) > Canned example',
    url: 'https://docs.nestjs.com/first-steps',
    score: 9.5,
  },
  {
    index: 2,
    sourceId: 'stub/modules',
    chunkId: 'stub/modules#0',
    title: 'Modules (stub)',
    heading: 'Modules (stub) > Canned example',
    url: 'https://docs.nestjs.com/modules',
    score: 5.2,
  },
] as const;

/** M1 walking skeleton: a canned, deterministic answer. Replaced by the grounded pipeline later. */
@Injectable()
export class ChatService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  // eslint-disable-next-line @typescript-eslint/require-await -- keeps the generator shape of the real pipeline
  async *stream(input: ChatStreamInput): AsyncGenerator<SseEvent> {
    const startedAt = this.clock.now();
    const query = input.messages.at(-1)?.content ?? '';
    yield {
      event: 'meta',
      data: {
        requestId: input.requestId,
        model: this.config.CLAUDE_MODEL,
        retrieval: {
          query,
          topK: this.config.RETRIEVAL_TOP_K,
          retrievalMs: 0,
          topScore: STUB_SOURCES[0].score,
          minScore: this.config.RETRIEVAL_MIN_SCORE,
          sources: STUB_SOURCES.map((s) => ({ ...s })),
        },
      },
    };
    for (const text of [
      'This is a canned answer ',
      'from the stub pipeline [1]. ',
      'No model was called [2].',
    ]) {
      yield { event: 'delta', data: { text } };
    }
    for (const source of STUB_SOURCES) {
      yield {
        event: 'citation',
        data: {
          index: source.index,
          sourceId: source.sourceId,
          chunkId: source.chunkId,
          title: source.title,
          heading: source.heading,
          url: source.url,
          snippet: 'Canned passage used by the stub pipeline.',
        },
      };
    }
    yield {
      event: 'usage',
      data: {
        model: this.config.CLAUDE_MODEL,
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
    };
    yield {
      event: 'done',
      data: {
        requestId: input.requestId,
        finishReason: 'answered',
        refusalReason: null,
        citedSourceIds: STUB_SOURCES.map((s) => s.sourceId),
      },
    };
  }
}
