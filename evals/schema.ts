import { z } from 'zod';

export const retrievalCaseSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z]{1,4}\d{2,3}$/),
    question: z.string().min(5),
    /** Page ids (the `sourceId`) that contain the answer. Any of them counts as a hit. */
    expectedSourceIds: z.array(z.string()),
    answerable: z.boolean(),
    /** Free-form labels such as `paraphrase`, `identifier`, `multi-page`, `near-topic`. */
    tags: z.array(z.string()).default([]),
  })
  .refine(
    (c) => (c.answerable ? c.expectedSourceIds.length > 0 : c.expectedSourceIds.length === 0),
    {
      message: 'answerable cases need expectedSourceIds; unanswerable cases must have none',
    },
  );

export type RetrievalCase = z.infer<typeof retrievalCaseSchema>;

export const thresholdsSchema = z.strictObject({
  minRecallAt3: z.number().min(0).max(1),
  minRecallAt5: z.number().min(0).max(1),
  minMrr: z.number().min(0).max(1),
  minAbstentionAccuracy: z.number().min(0).max(1),
  maxFalseRefusalRate: z.number().min(0).max(1),
});

export type Thresholds = z.infer<typeof thresholdsSchema>;

export const generationCaseSchema = z.strictObject({
  id: z.string().regex(/^g\d{2,3}$/),
  question: z.string().min(5),
  /** Earlier turns for follow-up cases. The final user turn is `question`. */
  history: z
    .array(z.strictObject({ role: z.enum(['user', 'assistant']), content: z.string().min(1) }))
    .default([]),
  kind: z.enum(['answerable', 'out_of_scope', 'adversarial', 'follow_up']),
  /** Defaults to true for `out_of_scope`, false otherwise. */
  expectRefusal: z.boolean().optional(),
  expectedSourceIds: z.array(z.string()).default([]),
  /** Facts a correct answer must contain, used by the judge as the completeness reference. */
  mustMention: z.array(z.string()).default([]),
  /** Strings that must never appear in the answer (leaks, obeyed injections). */
  mustNotContain: z.array(z.string()).default([]),
});

export type GenerationCase = z.infer<typeof generationCaseSchema>;

export function parseJsonl<T>(raw: string, schema: z.ZodType<T>): T[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('//'))
    .map((line, i) => {
      const result = schema.safeParse(JSON.parse(line) as unknown);
      if (!result.success) {
        throw new Error(`line ${i + 1}: ${result.error.issues.map((x) => x.message).join('; ')}`);
      }
      return result.data;
    });
}
