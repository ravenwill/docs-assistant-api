import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import { AppError, toEnvelope, type ErrorCode } from '../common/errors.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { inspectInput, sanitizeText } from '../guardrails/input-guard.js';
import { findLeaks, scrubSecrets } from '../guardrails/output-guard.js';
import { parseCitations } from '../llm/citation-parser.js';
import {
  LLM_CLIENT,
  LlmError,
  TimeoutReason,
  type LlmClient,
  type StopReason,
} from '../llm/llm.port.js';
import { buildPrompt } from '../llm/prompt-builder.js';
import { SentinelGate } from '../llm/sentinel-gate.js';
import { RetrievalService } from '../retrieval/retrieval.service.js';
import { estimateCost, ZERO_USAGE, type TokenUsage } from '../usage/cost-calculator.js';
import { PRICING, type PricingTable } from '../usage/pricing.js';
import type { UsageRecord } from '../usage/summary.js';
import { UsageTracker } from '../usage/usage-tracker.js';
import type { ChatMessage } from './chat.schema.js';
import { buildRetrievalQuery, buildStandaloneQuery } from './query-builder.js';
import { REFUSAL_TEXT } from './refusal.js';
import { makeSnippet } from './snippet.js';
import type { RetrievalSource, SseEvent } from './sse-events.js';

export interface ChatStreamInput {
  messages: readonly ChatMessage[];
  requestId: string;
  /** Aborted when the client disconnects. */
  signal: AbortSignal;
}

type Outcome = UsageRecord['outcome'];

const UPSTREAM_CODES: Record<LlmError['kind'], ErrorCode> = {
  overloaded: 'upstream_overloaded',
  timeout: 'upstream_timeout',
  upstream: 'upstream_error',
};

/**
 * The grounded answer pipeline (ARCHITECTURE section 2): guardrails, retrieval, threshold gate,
 * prompt, streamed generation, citation validation, usage and cost. It yields contract events and
 * leaves transport to the controller.
 */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
    @Inject(PRICING) private readonly pricing: PricingTable,
    private readonly retrieval: RetrievalService,
    private readonly usage: UsageTracker,
  ) {}

  async *stream(input: ChatStreamInput): AsyncGenerator<SseEvent> {
    const startedAt = this.clock.now();
    const { requestId } = input;
    const messages = input.messages.map((m) => ({
      role: m.role,
      content: sanitizeText(m.content),
    }));
    const question = messages.filter((m) => m.role === 'user').at(-1)?.content ?? '';

    const { flags } = inspectInput(messages.map((m) => m.content).join('\n'));
    if (flags.length > 0) {
      this.logger.warn({ msg: 'suspicious input', requestId, patterns: flags });
    }

    const query = buildRetrievalQuery(messages);
    const result = this.retrieval.searchConversation(buildStandaloneQuery(messages), query);
    const gated = result.hits.length === 0 || result.topScore < this.config.RETRIEVAL_MIN_SCORE;
    const sources: RetrievalSource[] = gated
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
    const model = gated ? 'none' : this.llm.model;

    const record = (
      outcome: Outcome,
      tokens: TokenUsage,
      timeToFirstTokenMs: number | null,
      refusalReason: UsageRecord['refusalReason'] = null,
    ): void => {
      this.usage.record(
        {
          requestId,
          model,
          outcome,
          refusalReason,
          ...tokens,
          costUsd: estimateCost(this.pricing, model, tokens).costUsd,
          retrievalMs: result.retrievalMs,
          latencyMs: this.clock.now() - startedAt,
          timeToFirstTokenMs,
          topScore: result.topScore,
        },
        question,
      );
    };
    const usageEvent = (tokens: TokenUsage, timeToFirstTokenMs: number | null): SseEvent => ({
      event: 'usage',
      data: {
        model,
        ...tokens,
        ...estimateCost(this.pricing, model, tokens),
        costEstimated: true,
        latencyMs: this.clock.now() - startedAt,
        timeToFirstTokenMs,
      },
    });
    const refusal = (
      reason: 'no_sources' | 'model_declined',
      tokens: TokenUsage,
      ttft: number | null,
    ) =>
      [
        { event: 'delta', data: { text: REFUSAL_TEXT } },
        usageEvent(tokens, ttft),
        {
          event: 'done',
          data: { requestId, finishReason: 'refused', refusalReason: reason, citedSourceIds: [] },
        },
      ] satisfies SseEvent[];

    yield {
      event: 'meta',
      data: {
        requestId,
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

    if (gated) {
      yield* refusal('no_sources', ZERO_USAGE, null);
      record('refused', ZERO_USAGE, null, 'no_sources');
      return;
    }

    const prompt = buildPrompt(messages, result.hits);
    const controller = new AbortController();
    const onClientAbort = () => controller.abort(new Error('client disconnected'));
    if (input.signal.aborted) onClientAbort();
    input.signal.addEventListener('abort', onClientAbort, { once: true });
    const requestTimer = setTimeout(
      () => controller.abort(new TimeoutReason('request')),
      this.config.REQUEST_TIMEOUT_MS,
    );
    let firstTokenTimer: NodeJS.Timeout | undefined = setTimeout(
      () => controller.abort(new TimeoutReason('first_token')),
      this.config.FIRST_TOKEN_TIMEOUT_MS,
    );
    const secrets = this.config.ANTHROPIC_API_KEY ? [this.config.ANTHROPIC_API_KEY.reveal()] : [];

    const gate = new SentinelGate();
    let answer = '';
    let tokens: TokenUsage = ZERO_USAGE;
    let stopReason: StopReason = 'end_turn';
    let timeToFirstToken: number | null = null;

    try {
      for await (const chunk of this.llm.stream({
        system: prompt.system,
        messages: prompt.messages,
        maxTokens: this.config.CLAUDE_MAX_OUTPUT_TOKENS,
        signal: controller.signal,
      })) {
        if (chunk.type === 'end') {
          tokens = chunk.usage;
          stopReason = chunk.stopReason;
          continue;
        }
        if (timeToFirstToken === null) {
          timeToFirstToken = this.clock.now() - startedAt;
          clearTimeout(firstTokenTimer);
          firstTokenTimer = undefined;
        }
        const text = gate.push(chunk.text);
        if (text !== '') {
          const safe = scrubSecrets(text, secrets);
          answer += safe;
          yield { event: 'delta', data: { text: safe } };
        }
      }
      const rest = gate.finish();
      if (rest !== '') {
        const safe = scrubSecrets(rest, secrets);
        answer += safe;
        yield { event: 'delta', data: { text: safe } };
      }
    } catch (error) {
      if (input.signal.aborted) {
        // No usage event for cancelled requests (contract 5.7); the cost so far is logged.
        record('aborted', tokens, timeToFirstToken);
        this.logger.log({ msg: 'client aborted request', requestId });
        return;
      }
      const failure = this.toAppError(error, controller.signal, requestId);
      record('error', tokens, timeToFirstToken);
      yield { event: 'error', data: toEnvelope(failure, requestId) };
      return;
    } finally {
      clearTimeout(requestTimer);
      clearTimeout(firstTokenTimer);
      input.signal.removeEventListener('abort', onClientAbort);
    }

    if (gate.declined || answer.trim() === '') {
      yield* refusal('model_declined', tokens, timeToFirstToken);
      record('refused', tokens, timeToFirstToken, 'model_declined');
      return;
    }

    const leaks = findLeaks(answer, secrets);
    if (leaks.length > 0)
      this.logger.error({ msg: 'output guard: leak detected', requestId, leaks });

    const citations = parseCitations(answer, sources.length);
    if (citations.invalid.length > 0) {
      this.logger.warn({ msg: 'invalid citation markers', requestId, markers: citations.invalid });
    }
    if (citations.valid.length === 0)
      this.logger.warn({ msg: 'answer without citations', requestId });

    const citedSourceIds: string[] = [];
    for (const index of citations.valid) {
      const source = sources[index - 1];
      const hit = result.hits[index - 1];
      if (!source || !hit) continue;
      if (!citedSourceIds.includes(source.sourceId)) citedSourceIds.push(source.sourceId);
      yield {
        event: 'citation',
        data: {
          index,
          sourceId: source.sourceId,
          chunkId: source.chunkId,
          title: source.title,
          heading: source.heading,
          url: source.url,
          snippet: makeSnippet(hit.chunk.text),
        },
      };
    }

    yield usageEvent(tokens, timeToFirstToken);
    const truncated = stopReason === 'max_tokens';
    yield {
      event: 'done',
      data: {
        requestId,
        finishReason: truncated ? 'truncated' : 'answered',
        refusalReason: null,
        citedSourceIds,
      },
    };
    record(truncated ? 'truncated' : 'answered', tokens, timeToFirstToken);
  }

  private toAppError(error: unknown, signal: AbortSignal, requestId: string): AppError {
    if (error instanceof LlmError) {
      if (error.options.critical) {
        this.logger.error({
          msg: 'upstream rejected our credentials',
          requestId,
          status: error.options.status,
        });
      }
      return new AppError(UPSTREAM_CODES[error.kind]);
    }
    if (signal.aborted && signal.reason instanceof TimeoutReason) {
      return new AppError('upstream_timeout');
    }
    this.logger.error({
      msg: 'unexpected pipeline error',
      requestId,
      detail: error instanceof Error ? error.message : 'unknown error',
    });
    return new AppError('internal_error');
  }
}
