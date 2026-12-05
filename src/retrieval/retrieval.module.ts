import { Global, Module } from '@nestjs/common';
import { RetrievalService } from './retrieval.service.js';

@Global()
@Module({ providers: [RetrievalService], exports: [RetrievalService] })
export class RetrievalModule {}
