import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { parseEnv } from '../../src/config/env.schema.js';

export interface TestApp {
  app: INestApplication;
  close: () => Promise<void>;
}

const BASE_ENV: Record<string, string> = {
  LLM_MODE: 'fake',
  LOG_LEVEL: 'silent',
  USAGE_LOG_FILE: '',
  RATE_LIMIT_CHAT_PER_MINUTE: '1000',
  RATE_LIMIT_GLOBAL_PER_MINUTE: '1000',
  DAILY_BUDGET_USD: '0',
};

/**
 * Boots the real AppModule with the same HTTP setup as main.ts. Environment overrides are applied
 * to process.env for the lifetime of the app, because configuration is validated from there.
 */
export async function createTestApp(
  env: Record<string, string> = {},
  customise: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestApp> {
  const previous = { ...process.env };
  for (const key of ['ANTHROPIC_API_KEY', 'LLM_MODE']) delete process.env[key];
  Object.assign(process.env, BASE_ENV, env);

  const builder = customise(Test.createTestingModule({ imports: [AppModule] }));
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  configureApp(app, parseEnv(process.env));
  await app.init();

  return {
    app,
    close: async () => {
      await app.close();
      for (const key of Object.keys(process.env)) {
        if (!(key in previous)) delete process.env[key];
      }
      Object.assign(process.env, previous);
    },
  };
}
