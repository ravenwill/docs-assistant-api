import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { JsonContentTypeGuard } from './content-type.guard.js';

@Module({
  controllers: [ChatController],
  providers: [ChatService, JsonContentTypeGuard],
})
export class ChatModule {}
