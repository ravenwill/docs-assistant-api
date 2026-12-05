import type { Chunk } from './types.js';

export interface ChunkInput {
  sourceId: string;
  url: string;
  markdown: string;
  fallbackTitle: string;
  maxChars: number;
}

export interface ChunkedDocument {
  title: string;
  chunks: Chunk[];
  sectionCount: number;
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;

/** Plain text of a heading: no backticks, emphasis or link syntax. */
export function plainHeading(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Anchor as produced by the docs site: lowercase words joined by hyphens, punctuation removed. */
export function slugify(heading: string): string {
  return plainHeading(heading)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

interface Section {
  path: string[];
  anchor: string | null;
  lines: string[];
}

function splitSections(
  markdown: string,
  fallbackTitle: string,
): { title: string; sections: Section[] } {
  const sections: Section[] = [];
  const stack: { level: number; text: string }[] = [];
  let title = fallbackTitle;
  let titleSeen = false;
  let current: Section = { path: [fallbackTitle], anchor: null, lines: [] };
  let inFence = false;

  const flush = () => {
    if (current.lines.some((l) => l.trim() !== '')) sections.push(current);
  };

  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) inFence = !inFence;
    const match = inFence ? null : HEADING.exec(line);
    if (!match) {
      current.lines.push(line);
      continue;
    }
    const level = (match[1] ?? '').length;
    const text = plainHeading(match[2] ?? '');
    if (!titleSeen) {
      // The first heading of an upstream page is the page title, whatever its level.
      titleSeen = true;
      title = text;
      current.path = [title];
      continue;
    }
    flush();
    while (stack.length > 0 && (stack.at(-1)?.level ?? 0) >= level) stack.pop();
    stack.push({ level, text });
    current = { path: [title, ...stack.map((s) => s.text)], anchor: slugify(text), lines: [] };
  }
  flush();
  return { title, sections };
}

/** Splits into paragraphs; a fenced code block is always one paragraph and is never split. */
function toParagraphs(lines: string[]): { text: string; isCode: boolean }[] {
  const paragraphs: { text: string; isCode: boolean }[] = [];
  let buffer: string[] = [];
  let inFence = false;
  const flush = (isCode: boolean) => {
    const text = buffer.join('\n').trim();
    if (text !== '') paragraphs.push({ text, isCode });
    buffer = [];
  };
  for (const line of lines) {
    if (FENCE.test(line)) {
      if (!inFence) flush(false);
      buffer.push(line);
      inFence = !inFence;
      if (!inFence) flush(true);
      continue;
    }
    if (!inFence && line.trim() === '') {
      flush(false);
      continue;
    }
    buffer.push(line);
  }
  flush(inFence);
  return paragraphs;
}

/** Breaks an over-long prose paragraph on sentence boundaries, then on whitespace as a last resort. */
function splitLongProse(text: string, maxChars: number): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (current !== '' && current.length + 1 + sentence.length > maxChars) {
      pieces.push(current);
      current = '';
    }
    current = current === '' ? sentence : `${current} ${sentence}`;
    while (current.length > maxChars) {
      const cut = current.lastIndexOf(' ', maxChars);
      const at = cut > 0 ? cut : maxChars;
      pieces.push(current.slice(0, at).trim());
      current = current.slice(at).trim();
    }
  }
  if (current !== '') pieces.push(current);
  return pieces;
}

function packSection(paragraphs: { text: string; isCode: boolean }[], maxChars: number): string[] {
  const units: { text: string; isCode: boolean }[] = paragraphs.flatMap((p) =>
    p.isCode || p.text.length <= maxChars
      ? [p]
      : splitLongProse(p.text, maxChars).map((text) => ({ text, isCode: false })),
  );

  const joinedLength = (parts: string[]) => parts.join('\n\n').length;
  const chunks: string[] = [];
  let current: string[] = [];
  for (const unit of units) {
    if (current.length > 0 && joinedLength([...current, unit.text]) > maxChars) {
      chunks.push(current.join('\n\n'));
      // One paragraph of overlap keeps context across the boundary when it is small prose.
      const last = current.at(-1) ?? '';
      const overlap = !FENCE.test(last) && last.length <= maxChars / 3 ? [last] : [];
      current = joinedLength([...overlap, unit.text]) <= maxChars ? overlap : [];
    }
    current.push(unit.text);
  }
  if (current.length > 0) chunks.push(current.join('\n\n'));
  return chunks;
}

export function chunkDocument(input: ChunkInput): ChunkedDocument {
  const { title, sections } = splitSections(input.markdown, input.fallbackTitle);
  const chunks: Chunk[] = [];
  for (const section of sections) {
    const packed = packSection(toParagraphs(section.lines), input.maxChars);
    for (const text of packed) {
      const ordinal = chunks.length;
      chunks.push({
        id: `${input.sourceId}#${ordinal}`,
        sourceId: input.sourceId,
        title,
        heading: section.path.join(' > '),
        url: section.anchor ? `${input.url}#${section.anchor}` : input.url,
        ordinal,
        text,
      });
    }
  }
  return { title, chunks, sectionCount: sections.length };
}
