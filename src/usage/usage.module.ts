import { Global, Module } from '@nestjs/common';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { loadPricing, PRICING } from './pricing.js';
import { UsageTracker } from './usage-tracker.js';

@Global()
@Module({
  providers: [
    UsageTracker,
    // Fails fast at boot when the price table is missing or malformed.
    {
      provide: PRICING,
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => loadPricing(c.PRICING_FILE),
    },
  ],
  exports: [UsageTracker, PRICING],
})
export class UsageModule {}
