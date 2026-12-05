import { stem, tokenize } from './tokenizer.js';

describe('tokenize', () => {
  it('splits camelCase identifiers and keeps the whole identifier', () => {
    const tokens = tokenize('useFactory');
    expect(tokens).toContain('usefactory');
    expect(tokens).toContain('factory');
  });

  it('lowercases, splits on punctuation and drops stop words', () => {
    expect(tokenize('How do I register a provider?')).toEqual(['register', 'provider']);
  });

  it('splits dotted file names', () => {
    expect(tokenize('app.module.ts')).toEqual(['app', 'module', 'ts']);
  });

  it('handles acronym boundaries', () => {
    expect(tokenize('HTTPServer')).toEqual(
      expect.arrayContaining(['httpserver', 'http', 'server']),
    );
  });

  it('returns nothing for empty or punctuation-only input', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize('?!...')).toEqual([]);
  });
});

describe('stem', () => {
  it.each([
    ['providers', 'provider'],
    ['dependencies', 'dependency'],
    ['guards', 'guard'],
    ['routing', 'rout'],
    ['injected', 'inject'],
    ['class', 'class'],
    ['status', 'status'],
    ['pipe', 'pipe'],
  ])('%s -> %s', (input, expected) => {
    expect(stem(input)).toBe(expected);
  });

  it('is applied equally to documents and queries so plural questions still match', () => {
    expect(tokenize('guards')).toEqual(tokenize('guard'));
  });
});
