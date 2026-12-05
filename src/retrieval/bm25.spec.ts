import { Bm25Retriever } from './bm25.js';
import type { Chunk } from './types.js';

function chunk(id: string, heading: string, text: string): Chunk {
  const [sourceId = id] = id.split('#');
  return {
    id,
    sourceId,
    title: heading.split(' > ')[0] ?? heading,
    heading,
    url: `https://docs.example.test/${sourceId}`,
    ordinal: 0,
    text,
  };
}

const FIXTURE = [
  chunk('guards#0', 'Guards', 'A guard decides whether a request is handled by the route handler.'),
  chunk(
    'providers#0',
    'Providers > Factory providers',
    'The useFactory syntax creates a provider dynamically from a factory function.',
  ),
  chunk('pipes#0', 'Pipes', 'A pipe transforms or validates input data before the handler runs.'),
  chunk('cors#0', 'CORS', 'Cross-origin resource sharing lets a browser call another origin.'),
];

describe('Bm25Retriever', () => {
  const retriever = new Bm25Retriever(FIXTURE);

  it('ranks the chunk that contains the query terms first', () => {
    const { hits, topScore } = retriever.search('How does a guard decide on a request?', 3);
    expect(hits[0]?.chunk.id).toBe('guards#0');
    expect(topScore).toBe(hits[0]?.score);
  });

  it('matches code identifiers via camelCase parts', () => {
    expect(retriever.search('factory provider', 2).hits[0]?.chunk.id).toBe('providers#0');
    expect(retriever.search('useFactory', 2).hits[0]?.chunk.id).toBe('providers#0');
  });

  it('boosts heading terms', () => {
    expect(retriever.search('CORS', 1).hits[0]?.chunk.id).toBe('cors#0');
  });

  it('returns nothing and a zero top score when no term matches', () => {
    const result = retriever.search('capital of France', 5);
    expect(result.hits).toEqual([]);
    expect(result.topScore).toBe(0);
  });

  it('respects k and returns scores in descending order', () => {
    const { hits } = retriever.search('request handler data', 2);
    expect(hits.length).toBeLessThanOrEqual(2);
    for (let i = 1; i < hits.length; i++) {
      expect(hits[i - 1]!.score).toBeGreaterThanOrEqual(hits[i]!.score);
    }
  });

  it('is deterministic', () => {
    expect(retriever.search('request', 4)).toEqual(retriever.search('request', 4));
  });

  it('handles an empty index', () => {
    expect(new Bm25Retriever([]).search('anything', 3).hits).toEqual([]);
  });
});
