import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { APP_VERSION } from '../version.js';

export interface HealthBody {
  status: 'ok' | 'degraded';
  version: string;
  uptimeSeconds: number;
  model: string;
  llmMode: 'live' | 'fake';
  corpus: { name: string; documents: number; chunks: number; builtAt: string };
}

@Controller('health')
export class HealthController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get()
  check(@Res({ passthrough: true }) res: Response): HealthBody {
    const keyOk = this.config.llmMode === 'fake' || this.config.ANTHROPIC_API_KEY !== undefined;
    // Corpus wiring arrives with retrieval (M2); until then the skeleton reports an empty corpus.
    const corpus = {
      name: 'nestjs-docs',
      documents: 0,
      chunks: 0,
      builtAt: new Date(0).toISOString(),
    };
    const ok = keyOk;
    if (!ok) res.status(503);
    return {
      status: ok ? 'ok' : 'degraded',
      version: APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      model: this.config.CLAUDE_MODEL,
      llmMode: this.config.llmMode,
      corpus,
    };
  }
}
