import Anthropic from '@anthropic-ai/sdk';
import type { Secret } from '../config/secret.js';
import {
  LlmError,
  TimeoutReason,
  type LlmChunk,
  type LlmClient,
  type LlmRequest,
  type StopReason,
} from './llm.port.js';

interface StatusLike {
  status?: unknown;
  name?: unknown;
}

/**
 * Maps any thrown value to a provider-agnostic LlmError (ARCHITECTURE section 9):
 * 429/529 -> overloaded, 408 or connection timeout -> timeout, everything else -> upstream.
 * A 401/403 (bad key) is flagged critical so the caller can log it loudly without exposing it.
 */
export function mapUpstreamError(error: unknown, signal?: AbortSignal): unknown {
  if (error instanceof LlmError) return error;
  if (signal?.aborted === true && signal.reason instanceof TimeoutReason) {
    return new LlmError('timeout');
  }
  const { status, name } = (error ?? {}) as StatusLike;
  if (typeof status === 'number') {
    if (status === 429 || status === 529) return new LlmError('overloaded', { status });
    if (status === 408 || status === 504) return new LlmError('timeout', { status });
    return new LlmError('upstream', { status, critical: status === 401 || status === 403 });
  }
  if (name === 'APIConnectionTimeoutError') return new LlmError('timeout');
  if (name === 'APIConnectionError') return new LlmError('upstream');
  return error;
}

function toStopReason(reason: string | null | undefined): StopReason {
  if (reason === 'end_turn' || reason === 'stop_sequence') return 'end_turn';
  if (reason === 'max_tokens') return 'max_tokens';
  return 'other';
}

/** Real client. Selected only when a key is configured; the key is never logged or returned. */
export class AnthropicLlmClient implements LlmClient {
  readonly mode = 'live' as const;
  private readonly sdk: Anthropic;

  constructor(
    apiKey: Secret,
    readonly model: string,
    maxRetries: number,
  ) {
    // The SDK retries 408/409/429/5xx and connection errors before the first byte only.
    this.sdk = new Anthropic({ apiKey: apiKey.reveal(), maxRetries });
  }

  async *stream(request: LlmRequest): AsyncGenerator<LlmChunk> {
    try {
      const stream = this.sdk.messages.stream(
        {
          model: this.model,
          max_tokens: request.maxTokens,
          // The static system prompt is cacheable; retrieved documents vary per request.
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
        },
        { signal: request.signal },
      );
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          yield { type: 'text', text: event.delta.text };
        }
      }
      const message = await stream.finalMessage();
      yield {
        type: 'end',
        stopReason: toStopReason(message.stop_reason),
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          cacheCreationTokens: message.usage.cache_creation_input_tokens ?? 0,
        },
      };
    } catch (error) {
      throw mapUpstreamError(error, request.signal);
    }
  }
}
