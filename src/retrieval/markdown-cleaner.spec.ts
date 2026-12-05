import { cleanMarkdown } from './markdown-cleaner.js';

describe('cleanMarkdown', () => {
  it('keeps only the TypeScript variant of dual code blocks and turns filenames into comments', () => {
    const input = [
      '```typescript',
      '@@filename(cats.controller)',
      'const a: string = "ts";',
      '@@switch',
      'const a = "js";',
      '```',
    ].join('\n');
    expect(cleanMarkdown(input)).toBe(
      ['```typescript', '// cats.controller', 'const a: string = "ts";', '```'].join('\n'),
    );
  });

  it('drops site components, figures, images and lone layout tags', () => {
    const input = [
      '### Title',
      '<figure><img src="/a.png" /></figure>',
      '<app-banner-devtools></app-banner-devtools>',
      '<div class="row">',
      'Real text ![diagram](/x.png) stays.',
      '</div>',
    ].join('\n');
    expect(cleanMarkdown(input)).toBe('### Title\nReal text  stays.');
  });

  it('flattens callouts and block quotes', () => {
    expect(cleanMarkdown('> info **Hint** Use the CLI.\n> second line')).toBe(
      'Hint: Use the CLI.\nsecond line',
    );
  });

  it('removes front matter and normalises line endings', () => {
    expect(cleanMarkdown('---\ntitle: x\n---\r\n# Page\r\n\r\n\r\n\r\ntext')).toBe(
      '# Page\n\ntext',
    );
  });

  it('never alters code inside fences other than the markers', () => {
    const code = ['```ts', '<div>', '> not a quote', '# not a heading', '```'].join('\n');
    expect(cleanMarkdown(code)).toBe(code);
  });

  it('handles a filename marker without arguments', () => {
    expect(cleanMarkdown('```ts\n@@filename()\nx\n```')).toBe('```ts\nx\n```');
  });
});
