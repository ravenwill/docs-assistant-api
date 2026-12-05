export const SNIPPET_MAX_CHARS = 300;

/** Plain-text excerpt of a chunk: no code fences, collapsed whitespace, at most 300 characters. */
export function makeSnippet(text: string): string {
  const plain = text
    .replace(/^\s*(```|~~~).*$/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= SNIPPET_MAX_CHARS) return plain;
  const cut = plain.slice(0, SNIPPET_MAX_CHARS - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > SNIPPET_MAX_CHARS * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
