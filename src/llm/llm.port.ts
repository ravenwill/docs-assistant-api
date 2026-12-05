import type { TokenUsage } from '../usage/cost-calculator.js';

export const LLM_CLIENT = Symbol('LLM_CLIENT');

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmRequest {
  system: string;
  messages: readonly LlmMessage[];
  maxTokens: number;
  /** Aborted on client disconnect, timeouts and shutdown so no upstream call outlives its request. */
  signal: AbortSignal;
}

export type StopReason = 'end_turn' | 'max_tokens' | 'other';

export type LlmChunk =
  { type: 'text'; text: string } | { type: 'end'; usage: TokenUsage; stopReason: StopReason };

/** The only seam to Claude. The fake client implements it for tests and `LLM_MODE=fake`. */
export interface LlmClient {
  readonly mode: 'live' | 'fake';
  readonly model: string;
  stream(request: LlmRequest): AsyncIterable<LlmChunk>;
}

export type LlmErrorKind = 'overloaded' | 'timeout' | 'upstream';

/** Provider-agnostic failure. It never carries the upstream message, which may echo request data. */
export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    readonly options: { status?: number; critical?: boolean } = {},
  ) {
    super(`llm ${kind}`);
    this.name = 'LlmError';
  }
}

/** Reason attached to an AbortSignal when one of our own timers fires. */
export class TimeoutReason extends Error {
  constructor(readonly which: 'first_token' | 'request') {
    super(`${which} timeout`);
    this.name = 'TimeoutReason';
  }
}
