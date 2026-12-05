const FENCE = /^\s*(```|~~~)/;
const FILENAME_MARKER = /^\s*@@filename(?:\(([^)]*)\))?\s*$/;
const SWITCH_MARKER = /^\s*@@switch\s*$/;
// A line made only of one HTML tag (layout wrappers, banners, <figure>, <app-*> components).
const LONE_TAG = /^\s*<\/?[A-Za-z][\w-]*(\s[^>]*)?\/?>\s*$/;
const FIGURE_LINE = /^\s*<figure[\s>].*<\/figure>\s*$/i;
const APP_COMPONENT = /^\s*<\/?app-[\w-]+/i;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const CALLOUT = /^>\s*(info|warning|error|success)\s+\*\*([^*]+)\*\*\s*/i;

/**
 * Turns an upstream docs.nestjs.com page into plain Markdown for retrieval:
 * - drops front matter, images, layout tags and Angular site components;
 * - keeps only the TypeScript variant of dual TS/JS code blocks (`@@switch`);
 * - turns `@@filename(x)` markers into a leading comment so the file name stays searchable;
 * - flattens `> info **Hint**` callouts into `Hint: ...` lines.
 * Code fences are never altered otherwise.
 */
export function cleanMarkdown(raw: string): string {
  let text = raw.replace(/\r\n?/g, '\n');
  if (text.startsWith('---\n')) {
    const end = text.indexOf('\n---\n', 4);
    if (end !== -1) text = text.slice(end + 5);
  }

  const out: string[] = [];
  let inFence = false;
  let skippingJsVariant = false;

  for (const line of text.split('\n')) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      skippingJsVariant = false;
      out.push(line);
      continue;
    }
    if (inFence) {
      if (skippingJsVariant) continue;
      if (SWITCH_MARKER.test(line)) {
        skippingJsVariant = true;
        continue;
      }
      const filename = FILENAME_MARKER.exec(line);
      if (filename) {
        const name = (filename[1] ?? '').split(',')[0]?.trim() ?? '';
        if (name !== '') out.push(`// ${name}`);
        continue;
      }
      out.push(line);
      continue;
    }

    if (FIGURE_LINE.test(line) || APP_COMPONENT.test(line) || LONE_TAG.test(line)) continue;
    let cleaned = line.replace(IMAGE, '');
    cleaned = cleaned.replace(CALLOUT, (_m, _kind: string, label: string) => `${label.trim()}: `);
    cleaned = cleaned.replace(/^>\s?/, '');
    out.push(cleaned.replace(/[ \t]+$/g, ''));
  }

  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
