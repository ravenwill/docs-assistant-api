/**
 * Retrieval-only debugging: prints the ranked passages for a question, with scores and links.
 *   npm run search -- "How do I use useFactory?"
 */
import path from 'node:path';
import { parseEnv } from '../src/config/env.schema.js';
import { Bm25Retriever } from '../src/retrieval/bm25.js';
import { loadCorpus } from '../src/retrieval/corpus-loader.js';

const question = process.argv.slice(2).join(' ').trim();
if (question === '') {
  process.stderr.write('usage: npm run search -- "your question"\n');
  process.exit(2);
}

const config = parseEnv(process.env);
const corpus = loadCorpus(path.resolve(process.cwd(), config.CORPUS_DIR));
const { hits, topScore } = new Bm25Retriever(corpus.chunks).search(
  question,
  config.RETRIEVAL_TOP_K,
);

process.stdout.write(
  `top score ${topScore} (gate ${config.RETRIEVAL_MIN_SCORE}): ${topScore < config.RETRIEVAL_MIN_SCORE ? 'would refuse' : 'would answer'}\n\n`,
);
for (const [i, hit] of hits.entries()) {
  process.stdout.write(
    `[${i + 1}] ${hit.score.toFixed(2)}  ${hit.chunk.heading}\n    ${hit.chunk.url}\n`,
  );
}
