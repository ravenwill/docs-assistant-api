import { findInjectionPatterns } from './injection-patterns.js';

// Control characters other than tab, newline and carriage return.
// eslint-disable-next-line no-control-regex -- matching control characters is the purpose
const CONTROL_CHARS = new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]', 'g');

/** Strips control characters. Length and count limits are enforced by the request schema. */
export function sanitizeText(text: string): string {
  return text.replace(CONTROL_CHARS, '');
}

export interface InputInspection {
  /** Ids of matched injection patterns. Informational: suspicious input is logged, not blocked. */
  flags: string[];
}

/**
 * Looks for injection phrasing in user text. It never blocks: questions about security topics
 * would trigger false positives. The flags go to the log with the request id (ADR-0005, layer 6).
 */
export function inspectInput(text: string): InputInspection {
  return { flags: findInjectionPatterns(text) };
}
