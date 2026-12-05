import { chunkDocument, plainHeading, slugify } from './chunker.js';

const base = {
  sourceId: 'fundamentals/demo',
  url: 'https://docs.example.test/fundamentals/demo',
  fallbackTitle: 'demo',
};

describe('slugify / plainHeading', () => {
  it('matches the docs site anchors', () => {
    expect(slugify('Factory providers: `useFactory`')).toBe('factory-providers-usefactory');
    expect(slugify('Route wildcards')).toBe('route-wildcards');
  });

  it('strips markdown from headings', () => {
    expect(plainHeading('The [`Reflector`](/x) **class**')).toBe('The Reflector class');
  });
});

describe('chunkDocument', () => {
  it('uses the first heading as the title and builds heading paths and anchors', () => {
    const markdown = [
      '### Demo page',
      'Intro paragraph.',
      '#### First section',
      'First body.',
      '##### Nested part',
      'Nested body.',
      '#### Second section',
      'Second body.',
    ].join('\n');
    const doc = chunkDocument({ ...base, markdown, maxChars: 1500 });
    expect(doc.title).toBe('Demo page');
    expect(doc.chunks.map((c) => c.heading)).toEqual([
      'Demo page',
      'Demo page > First section',
      'Demo page > First section > Nested part',
      'Demo page > Second section',
    ]);
    expect(doc.chunks.map((c) => c.url)).toEqual([
      base.url,
      `${base.url}#first-section`,
      `${base.url}#nested-part`,
      `${base.url}#second-section`,
    ]);
    expect(doc.chunks.map((c) => c.id)).toEqual([
      'fundamentals/demo#0',
      'fundamentals/demo#1',
      'fundamentals/demo#2',
      'fundamentals/demo#3',
    ]);
    expect(doc.sectionCount).toBe(4);
  });

  it('does not treat headings inside code fences as headings', () => {
    const markdown = ['### Page', '#### Real', '```bash', '# a comment', '```', 'after'].join('\n');
    const doc = chunkDocument({ ...base, markdown, maxChars: 1500 });
    expect(doc.chunks).toHaveLength(1);
    expect(doc.chunks[0]?.text).toContain('# a comment');
  });

  it('splits long sections on paragraph boundaries with one paragraph of overlap', () => {
    const paragraphs = Array.from({ length: 8 }, (_, i) => `Paragraph ${i} ${'x'.repeat(80)}`);
    const markdown = `### Page\n#### Long\n${paragraphs.join('\n\n')}`;
    const doc = chunkDocument({ ...base, markdown, maxChars: 300 });
    expect(doc.chunks.length).toBeGreaterThan(1);
    for (const chunk of doc.chunks) expect(chunk.text.length).toBeLessThanOrEqual(300);
    const [first, second] = doc.chunks;
    const lastOfFirst = first!.text.split('\n\n').at(-1);
    expect(second!.text.startsWith(lastOfFirst!)).toBe(true);
  });

  it('never splits a code fence, even when it is larger than the limit', () => {
    const code = [
      '```ts',
      ...Array.from({ length: 40 }, (_, i) => `const line${i} = ${i};`),
      '```',
    ].join('\n');
    const markdown = `### Page\n#### Code\nBefore.\n\n${code}\n\nAfter.`;
    const doc = chunkDocument({ ...base, markdown, maxChars: 200 });
    const withFence = doc.chunks.filter((c) => c.text.includes('```'));
    for (const chunk of withFence) {
      expect((chunk.text.match(/```/g) ?? []).length % 2).toBe(0);
    }
    expect(doc.chunks.some((c) => c.text.includes('const line39 = 39;'))).toBe(true);
  });

  it('splits an over-long prose paragraph on sentences', () => {
    const sentence = `${'word '.repeat(30).trim()}.`;
    const markdown = `### Page\n#### Wall\n${Array.from({ length: 6 }, () => sentence).join(' ')}`;
    const doc = chunkDocument({ ...base, markdown, maxChars: 400 });
    expect(doc.chunks.length).toBeGreaterThan(1);
    for (const chunk of doc.chunks) expect(chunk.text.length).toBeLessThanOrEqual(400);
  });

  it('falls back to the supplied title when the page has no heading and skips empty sections', () => {
    const doc = chunkDocument({ ...base, markdown: 'Just text.', maxChars: 1500 });
    expect(doc.title).toBe('demo');
    expect(doc.chunks[0]?.heading).toBe('demo');
    expect(chunkDocument({ ...base, markdown: '### Only a title', maxChars: 1500 }).chunks).toEqual(
      [],
    );
  });

  it('gives every chunk id, title, heading, url and text', () => {
    const doc = chunkDocument({ ...base, markdown: '### T\n#### S\nbody', maxChars: 1500 });
    for (const c of doc.chunks) {
      expect(c.id && c.title && c.heading && c.url && c.text).toBeTruthy();
    }
  });
});
