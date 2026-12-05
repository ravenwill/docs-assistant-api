import { z } from 'zod';

/**
 * Zod schemas for every SSE payload of API-CONTRACT.md section 5.4.
 * They are strict on purpose: the API must not emit fields the contract does not list.
 */
export const errorCodeSchema = z.enum([
  'invalid_request',
  'not_found',
  'method_not_allowed',
  'payload_too_large',
  'unsupported_media_type',
  'rate_limited',
  'budget_exceeded',
  'internal_error',
  'upstream_error',
  'upstream_overloaded',
  'upstream_timeout',
]);

export const retrievalSourceSchema = z.strictObject({
  index: z.number().int().min(1),
  sourceId: z.string().min(1),
  chunkId: z.string().min(1),
  title: z.string().min(1),
  heading: z.string().min(1),
  url: z.url(),
  score: z.number(),
});

export const metaPayloadSchema = z.strictObject({
  requestId: z.string().min(1),
  model: z.string().min(1),
  retrieval: z.strictObject({
    query: z.string(),
    topK: z.number().int().positive(),
    retrievalMs: z.number().min(0),
    topScore: z.number(),
    minScore: z.number(),
    sources: z.array(retrievalSourceSchema),
  }),
});

export const deltaPayloadSchema = z.strictObject({ text: z.string() });

export const citationPayloadSchema = z.strictObject({
  index: z.number().int().min(1),
  sourceId: z.string().min(1),
  chunkId: z.string().min(1),
  title: z.string().min(1),
  heading: z.string().min(1),
  url: z.url(),
  snippet: z.string().max(300),
});

export const usagePayloadSchema = z.strictObject({
  model: z.string().min(1),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  cacheReadTokens: z.number().int().min(0),
  cacheCreationTokens: z.number().int().min(0),
  costUsd: z.number().min(0).nullable(),
  costEstimated: z.literal(true),
  pricingVersion: z.string().nullable(),
  latencyMs: z.number().min(0),
  timeToFirstTokenMs: z.number().min(0).nullable(),
});

export const donePayloadSchema = z.strictObject({
  requestId: z.string().min(1),
  finishReason: z.enum(['answered', 'refused', 'truncated']),
  refusalReason: z.enum(['no_sources', 'model_declined']).nullable(),
  citedSourceIds: z.array(z.string()),
});

export const errorPayloadSchema = z.strictObject({
  error: z.strictObject({
    code: errorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    retryable: z.boolean(),
    details: z.array(z.strictObject({ path: z.string(), issue: z.string() })).optional(),
  }),
});

export type RetrievalSource = z.infer<typeof retrievalSourceSchema>;
export type MetaPayload = z.infer<typeof metaPayloadSchema>;
export type CitationPayload = z.infer<typeof citationPayloadSchema>;
export type UsagePayload = z.infer<typeof usagePayloadSchema>;
export type DonePayload = z.infer<typeof donePayloadSchema>;
export type ErrorPayload = z.infer<typeof errorPayloadSchema>;

export type SseEvent =
  | { event: 'meta'; data: MetaPayload }
  | { event: 'delta'; data: z.infer<typeof deltaPayloadSchema> }
  | { event: 'citation'; data: CitationPayload }
  | { event: 'usage'; data: UsagePayload }
  | { event: 'done'; data: DonePayload }
  | { event: 'error'; data: ErrorPayload };

export const eventSchemas = {
  meta: metaPayloadSchema,
  delta: deltaPayloadSchema,
  citation: citationPayloadSchema,
  usage: usagePayloadSchema,
  done: donePayloadSchema,
  error: errorPayloadSchema,
} as const;

export type SseEventName = keyof typeof eventSchemas;

/** Allowed orderings from contract section 5.3, expressed as a check over event names. */
export function isValidEventSequence(names: readonly string[]): boolean {
  const last = names.at(-1);
  if (last === 'error') {
    const body = names.slice(0, -1);
    const withoutMeta = body[0] === 'meta' ? body.slice(1) : body;
    return withoutMeta.every((n) => n === 'delta');
  }
  if (names[0] !== 'meta' || last !== 'done' || names.at(-2) !== 'usage') return false;
  const middle = names.slice(1, -2);
  const firstCitation = middle.indexOf('citation');
  const deltas = firstCitation === -1 ? middle : middle.slice(0, firstCitation);
  const citations = firstCitation === -1 ? [] : middle.slice(firstCitation);
  return (
    deltas.length >= 1 &&
    deltas.every((n) => n === 'delta') &&
    citations.every((n) => n === 'citation')
  );
}
