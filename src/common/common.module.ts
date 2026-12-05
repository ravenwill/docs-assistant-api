import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { CLOCK, systemClock } from './clock.js';
import { AllExceptionsFilter } from './http-exception.filter.js';

@Global()
@Module({
  providers: [
    { provide: CLOCK, useValue: systemClock },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [CLOCK],
})
export class CommonModule {}
