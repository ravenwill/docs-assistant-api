import { Global, Logger, Module } from '@nestjs/common';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { AnthropicLlmClient } from './anthropic.client.js';
import { FakeLlmClient } from './fake.client.js';
import { LLM_CLIENT, type LlmClient } from './llm.port.js';

export function createLlmClient(config: AppConfig, logger = new Logger('LlmModule')): LlmClient {
  if (config.llmMode === 'live' && config.ANTHROPIC_API_KEY !== undefined) {
    logger.log(`LLM mode: live, model ${config.CLAUDE_MODEL}`);
    return new AnthropicLlmClient(
      config.ANTHROPIC_API_KEY,
      config.CLAUDE_MODEL,
      config.ANTHROPIC_MAX_RETRIES,
    );
  }
  logger.warn(
    'LLM mode: fake. Answers come from a deterministic canned client; set ANTHROPIC_API_KEY for real answers.',
  );
  return new FakeLlmClient(config.CLAUDE_MODEL, config.FAKE_LLM_DELAY_MS);
}

@Global()
@Module({
  providers: [{ provide: LLM_CLIENT, inject: [APP_CONFIG], useFactory: createLlmClient }],
  exports: [LLM_CLIENT],
})
export class LlmModule {}
