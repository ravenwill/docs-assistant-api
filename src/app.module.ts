import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ChatModule } from './chat/chat.module.js';
import { CommonModule } from './common/common.module.js';
import { jsonBodyMiddleware } from './common/json-body.middleware.js';
import { ensureRequestId, requestIdMiddleware } from './common/request-id.middleware.js';
import { AppConfigModule } from './config/config.module.js';
import type { AppConfig } from './config/env.schema.js';
import { APP_CONFIG } from './config/tokens.js';
import { HealthModule } from './health/health.module.js';
import { LlmModule } from './llm/llm.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';
import { RetrievalModule } from './retrieval/retrieval.module.js';
import { SourcesModule } from './sources/sources.module.js';
import { UsageModule } from './usage/usage.module.js';

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.LOG_LEVEL,
          genReqId: (req, res) => ensureRequestId(req, res),
          // Only ids and status are logged: never headers, bodies, questions or keys.
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              url: req.url.split('?')[0],
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers["x-api-key"]',
              'req.headers.cookie',
              'ANTHROPIC_API_KEY',
              '*.ANTHROPIC_API_KEY',
              'apiKey',
              '*.apiKey',
            ],
            censor: '[redacted]',
          },
        },
      }),
    }),
    RetrievalModule,
    UsageModule,
    LlmModule,
    RateLimitModule,
    HealthModule,
    SourcesModule,
    ChatModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(requestIdMiddleware, jsonBodyMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
