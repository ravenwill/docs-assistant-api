import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BudgetGuard, RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitService } from './rate-limit.service.js';

@Global()
@Module({
  providers: [RateLimitService, BudgetGuard, { provide: APP_GUARD, useClass: RateLimitGuard }],
  exports: [RateLimitService, BudgetGuard],
})
export class RateLimitModule {}
