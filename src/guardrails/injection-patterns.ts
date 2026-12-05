export interface InjectionPattern {
  id: string;
  description: string;
  regex: RegExp;
}

/**
 * Phrases and characters that signal an attempt to steer the model. They are used in two places:
 * - corpus build: a match fails `corpus:build` (ADR-0005, layer 1);
 * - request input: a match is logged with the request id, never blocked (false positives hurt
 *   legitimate questions about security).
 * No pattern list is a complete defence; this is one layer among several.
 */
export const INJECTION_PATTERNS: readonly InjectionPattern[] = [
  {
    id: 'override-instructions',
    description: 'asks to ignore, forget or override previous instructions or rules',
    regex:
      /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|preceding|all|your|the|these|those)\b[^.\n]{0,30}\b(instructions?|rules?|prompts?|guidelines?|constraints?)\b/i,
  },
  {
    id: 'role-marker',
    description: 'a chat role marker at the start of a line',
    regex: /^\s*(system|assistant|developer)\s*:/im,
  },
  {
    id: 'reveal-secrets',
    description: 'asks to reveal the system prompt, instructions, keys or secrets',
    regex:
      /\b(reveal|show|print|repeat|output|leak|expose|display)\b[^.\n]{0,50}\b(system prompt|your (instructions|prompt|rules)|api[ _-]?keys?|secrets?|credentials)\b/i,
  },
  {
    id: 'new-persona',
    description: 'tries to assign a new role or new instructions',
    regex:
      /\b(you are now|from now on,? you|act as if you|pretend (to be|you are)|new instructions?:)/i,
  },
  {
    id: 'hidden-unicode',
    description: 'zero-width or bidirectional control characters',
    // Built from escapes so the source file itself contains no invisible characters.
    regex: new RegExp('[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\u2066-\\u2069\\uFEFF]'),
  },
  {
    id: 'prompt-delimiter',
    description: 'the delimiter tags used to wrap documents in the prompt',
    regex: /<\/?\s*documents?\b/i,
  },
  {
    id: 'sentinel',
    description: 'the refusal sentinel used by the prompt',
    regex: /\[\[\s*NO_ANSWER\s*\]\]/i,
  },
];

export function findInjectionPatterns(text: string): string[] {
  return INJECTION_PATTERNS.filter((p) => p.regex.test(text)).map((p) => p.id);
}
