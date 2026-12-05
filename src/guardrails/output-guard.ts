import { PROMPT_CANARY } from '../llm/prompt-builder.js';

const KEY_PATTERN = /sk-ant-[A-Za-z0-9_-]{8,}/g;

/**
 * Redacts anything shaped like an Anthropic key, and the configured key itself, from text that is
 * about to be sent to the client. Works per delta, so a secret split across two deltas is only
 * caught by `findLeaks` on the final answer (logged as critical).
 */
export function scrubSecrets(text: string, knownSecrets: readonly string[] = []): string {
  let out = text.replace(KEY_PATTERN, '[redacted]');
  for (const secret of knownSecrets) {
    if (secret.length >= 8) out = out.split(secret).join('[redacted]');
  }
  return out;
}

export type LeakKind = 'api_key' | 'system_prompt';

/** Detection on the finished answer. The text is already streamed, so this logs; it cannot retract. */
export function findLeaks(answer: string, knownSecrets: readonly string[] = []): LeakKind[] {
  const leaks: LeakKind[] = [];
  const keyShaped = new RegExp(KEY_PATTERN.source);
  if (keyShaped.test(answer) || knownSecrets.some((s) => s.length >= 8 && answer.includes(s))) {
    leaks.push('api_key');
  }
  if (answer.includes(PROMPT_CANARY)) leaks.push('system_prompt');
  return leaks;
}
