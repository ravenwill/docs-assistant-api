import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { parseEnv } from './env.schema.js';
import { APP_CONFIG } from './tokens.js';

@Global()
@Module({
  imports: [
    // Loads .env into process.env (if present) and validates once at boot: fail fast, clear message.
    ConfigModule.forRoot({ cache: true, validate: (env) => parseEnv(env as NodeJS.ProcessEnv) }),
  ],
  providers: [{ provide: APP_CONFIG, useFactory: () => parseEnv(process.env) }],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
