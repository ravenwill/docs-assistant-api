import { Body, Controller, Inject, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { requestIdOf } from '../common/http-exception.filter.js';
import { AppError, toEnvelope } from '../common/errors.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { AppConfig } from '../config/env.schema.js';
import { APP_CONFIG } from '../config/tokens.js';
import { BudgetGuard, RateLimitBucket } from '../rate-limit/rate-limit.guard.js';
import { buildChatRequestSchema } from './chat.schema.js';
import { ChatService } from './chat.service.js';
import { JsonContentTypeGuard } from './content-type.guard.js';
import { SseWriter } from './sse-writer.js';

@Controller('chat')
export class ChatController {
  private readonly validator: ZodValidationPipe<ReturnType<typeof buildChatRequestSchema>>;

  constructor(
    private readonly chat: ChatService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.validator = new ZodValidationPipe(
      buildChatRequestSchema({
        maxMessages: config.MAX_MESSAGES,
        maxMessageChars: config.MAX_MESSAGE_CHARS,
        maxQuestionChars: config.MAX_QUESTION_CHARS,
      }),
    );
  }

  @Post()
  @RateLimitBucket('chat')
  @UseGuards(BudgetGuard, JsonContentTypeGuard)
  async create(@Body() raw: unknown, @Res() res: Response): Promise<void> {
    // Validation runs before any SSE byte, so failures are normal JSON errors (contract 5.6).
    const body = this.validator.transform(raw);
    const requestId = requestIdOf(res);
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });

    const writer = new SseWriter(res, this.config.HEARTBEAT_MS);
    try {
      for await (const event of this.chat.stream({
        messages: body.messages,
        requestId,
        signal: abort.signal,
      })) {
        writer.write(event);
      }
    } catch (error) {
      if (!writer.hasStarted) throw error;
      const failure = new AppError('internal_error');
      writer.write({ event: 'error', data: toEnvelope(failure, requestId) });
    } finally {
      writer.end();
    }
  }
}
