import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { chunkSchema, manifestSchema, type Chunk, type Manifest } from './types.js';

export interface LoadedCorpus {
  chunks: Chunk[];
  manifest: Manifest;
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

/** Reads and validates the committed corpus artifacts. Throws with a clear message when invalid. */
export function loadCorpus(corpusDir: string): LoadedCorpus {
  const dir = path.resolve(corpusDir);
  const chunks = z
    .array(chunkSchema)
    .min(1)
    .parse(readJson(path.join(dir, 'chunks.json')));
  const manifest = manifestSchema.parse(readJson(path.join(dir, 'manifest.json')));
  if (manifest.chunks !== chunks.length) {
    throw new Error(
      `corpus manifest lists ${manifest.chunks} chunks but chunks.json has ${chunks.length}; run npm run corpus:build`,
    );
  }
  return { chunks, manifest };
}
