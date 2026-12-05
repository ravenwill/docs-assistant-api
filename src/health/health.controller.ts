import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { RetrievalService } from '../retrieval/retrieval.service.js';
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
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly retrieval: RetrievalService,
  ) {}

  @Get()
  check(@Res({ passthrough: true }) res: Response): HealthBody {
    const manifest = this.retrieval.manifest;
    const keyOk = this.config.llmMode === 'fake' || this.config.ANTHROPIC_API_KEY !== undefined;
    const ok = this.retrieval.isLoaded && keyOk;
    // Never calls Anthropic and never includes key material (contract section 3).
    if (!ok) res.status(503);
    return {
      status: ok ? 'ok' : 'degraded',
      version: APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      model: this.config.CLAUDE_MODEL,
      llmMode: this.config.llmMode,
      corpus: {
        name: manifest?.name ?? 'nestjs-docs',
        documents: manifest?.documents ?? 0,
        chunks: manifest?.chunks ?? 0,
        builtAt: manifest?.builtAt ?? new Date(0).toISOString(),
      },
    };
  }
}
