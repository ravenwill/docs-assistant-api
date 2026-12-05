import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '../common/errors.js';
import { RetrievalService } from '../retrieval/retrieval.service.js';

@Controller('sources')
export class SourcesController {
  constructor(private readonly retrieval: RetrievalService) {}

  @Get()
  list(@Res({ passthrough: true }) res: Response) {
    const manifest = this.retrieval.manifest;
    if (!manifest) throw new AppError('internal_error');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return {
      corpus: {
        name: manifest.name,
        title: manifest.title,
        license: manifest.license,
        licenseUrl: manifest.licenseUrl,
        attribution: manifest.attribution,
        upstreamUrl: manifest.upstreamUrl,
        upstreamCommit: manifest.upstreamCommit,
        builtAt: manifest.builtAt,
      },
      sources: [...manifest.sources].sort((a, b) => a.id.localeCompare(b.id)),
    };
  }
}
