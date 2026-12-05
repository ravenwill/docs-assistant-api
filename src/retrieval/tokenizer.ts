const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'can',
  'do',
  'does',
  'for',
  'from',
  'has',
  'have',
  'how',
  'i',
  'if',
  'in',
  'is',
  'it',
  'its',
  'my',
  'of',
  'on',
  'or',
  'so',
  'that',
  'the',
  'their',
  'then',
  'there',
  'these',
  'this',
  'to',
  'use',
  'used',
  'using',
  'was',
  'we',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'you',
  'your',
  'should',
  'would',
  'about',
  'into',
  'than',
  'also',
  'not',
  'any',
  'all',
  'one',
  'me',
  'am',
  'tell',
]);

/** Light suffix stemming: plurals and -ing / -ed. Deliberately conservative to keep identifiers intact. */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && word.endsWith('sses')) return word.slice(0, -2);
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) {
    return word.slice(0, -1);
  }
  return word;
}

function camelParts(word: string): string[] {
  return word
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .filter((p) => p.length > 0);
}

/**
 * Lowercases, splits on non-alphanumerics, and keeps code identifiers useful: `useFactory` yields
 * `usefactory` plus its camelCase parts `use` and `factory`. Stop words are dropped after splitting.
 */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const word of text.split(/[^A-Za-z0-9]+/)) {
    if (word === '') continue;
    const parts = camelParts(word);
    const lower = word.toLowerCase();
    if (!STOP_WORDS.has(lower) && lower.length > 1) tokens.push(stem(lower));
    if (parts.length > 1) {
      for (const part of parts) {
        const p = part.toLowerCase();
        if (p.length > 1 && !STOP_WORDS.has(p)) tokens.push(stem(p));
      }
    }
  }
  return tokens;
}
