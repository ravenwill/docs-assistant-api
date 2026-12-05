import { buildRetrievalQuery } from './query-builder.js';
import { makeSnippet } from './snippet.js';

describe('buildRetrievalQuery', () => {
  it('uses the last user message when it is long enough to stand alone', () => {
    const q = 'How do I register a custom provider with useFactory?';
    expect(
      buildRetrievalQuery([
        { role: 'user', content: 'Earlier question about guards' },
        { role: 'assistant', content: 'An answer' },
        { role: 'user', content: q },
      ]),
    ).toBe(q);
  });

  it('prepends the previous user message for short follow-ups', () => {
    expect(
      buildRetrievalQuery([
        { role: 'user', content: 'How do guards work?' },
        { role: 'assistant', content: 'They decide access [1].' },
        { role: 'user', content: 'and for pipes?' },
      ]),
    ).toBe('How do guards work?\nand for pipes?');
  });

  it('works with a single short message', () => {
    expect(buildRetrievalQuery([{ role: 'user', content: 'pipes?' }])).toBe('pipes?');
  });
});

describe('makeSnippet', () => {
  it('collapses whitespace and removes fence lines', () => {
    expect(makeSnippet('Text\n\n```ts\nconst a = 1;\n```\nmore')).toBe('Text const a = 1; more');
  });

  it('caps the snippet at 300 characters', () => {
    const snippet = makeSnippet('word '.repeat(200));
    expect(snippet.length).toBeLessThanOrEqual(300);
    expect(snippet.endsWith('…')).toBe(true);
  });

  it('leaves short text untouched', () => {
    expect(makeSnippet('Short.')).toBe('Short.');
  });
});
