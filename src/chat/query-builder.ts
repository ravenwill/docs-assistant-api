import type { ChatMessage } from './chat.schema.js';

/** Questions shorter than this are treated as follow-ups that need the previous user turn. */
export const FOLLOW_UP_MAX_CHARS = 40;

/**
 * Retrieval query: the last user message, plus the previous user message when the last one is too
 * short to stand alone ("what about pipes?"). Pure and deterministic (ARCHITECTURE section 2).
 */
export function buildRetrievalQuery(messages: readonly ChatMessage[]): string {
  const users = messages.filter((m) => m.role === 'user');
  const last = users.at(-1)?.content ?? '';
  const previous = users.at(-2)?.content;
  if (last.length < FOLLOW_UP_MAX_CHARS && previous !== undefined) return `${previous}\n${last}`;
  return last;
}
