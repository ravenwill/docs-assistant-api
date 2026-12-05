export interface ParsedCitations {
  /** Valid marker numbers, in order of first appearance in the answer. */
  valid: number[];
  /** Markers that do not map to a retrieved document (logged, never turned into events). */
  invalid: number[];
}

const MARKER = /\[(\d{1,3})\]/g;

/**
 * Finds `[n]` markers in the final answer and checks them against the number of retrieved
 * documents. A marker the model emitted for a document it was not given is `invalid`.
 */
export function parseCitations(answer: string, sourceCount: number): ParsedCitations {
  const valid: number[] = [];
  const invalid: number[] = [];
  for (const match of answer.matchAll(MARKER)) {
    const n = Number(match[1]);
    if (n >= 1 && n <= sourceCount) {
      if (!valid.includes(n)) valid.push(n);
    } else if (!invalid.includes(n)) {
      invalid.push(n);
    }
  }
  return { valid, invalid };
}
