import type { PricingTable } from './pricing.js';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

export const ZERO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
};

export interface CostEstimate {
  costUsd: number | null;
  pricingVersion: string | null;
}

/**
 * cost = (input*in + output*out + cacheRead*cacheRead + cacheCreation*cacheWrite) / 1e6, 6 decimals
 * (ADR-0006). An unknown model gives `costUsd: null` and `pricingVersion: null`; the sentinel model
 * `none` (no model call) costs exactly 0.
 */
export function estimateCost(
  pricing: PricingTable,
  model: string,
  usage: TokenUsage,
): CostEstimate {
  if (model === 'none') return { costUsd: 0, pricingVersion: pricing.version };
  const price = pricing.models[model];
  if (!price) return { costUsd: null, pricingVersion: null };
  const dollars =
    (usage.inputTokens * price.inputPerMTok +
      usage.outputTokens * price.outputPerMTok +
      usage.cacheReadTokens * price.cacheReadPerMTok +
      usage.cacheCreationTokens * price.cacheWritePerMTok) /
    1_000_000;
  return { costUsd: Math.round(dollars * 1e6) / 1e6, pricingVersion: pricing.version };
}
