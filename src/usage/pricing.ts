import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const PRICING = Symbol('PRICING');

const price = z.number().min(0);

export const pricingSchema = z.strictObject({
  version: z.string().min(1),
  currency: z.literal('USD'),
  verifiedAt: z.iso.date(),
  source: z.url(),
  notes: z.string().optional(),
  models: z.record(
    z.string().min(1),
    z.strictObject({
      inputPerMTok: price,
      outputPerMTok: price,
      cacheReadPerMTok: price,
      cacheWritePerMTok: price,
    }),
  ),
});

export type PricingTable = z.infer<typeof pricingSchema>;
export type ModelPrice = PricingTable['models'][string];

export function loadPricing(file: string): PricingTable {
  const raw = JSON.parse(readFileSync(path.resolve(file), 'utf8')) as unknown;
  return pricingSchema.parse(raw);
}
