import type { Response } from 'express';
import type { SseEvent } from './sse-events.js';

export function formatSseEvent(event: SseEvent): string {
  // JSON.stringify never emits raw newlines, so `data:` is always a single line.
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

/** Transport only: no business logic. Writes SSE framing, headers and the keep-alive comment. */
export class SseWriter {
  private heartbeat: NodeJS.Timeout | undefined;
  private started = false;

  constructor(
    private readonly res: Response,
    private readonly heartbeatMs: number,
  ) {}

  get hasStarted(): boolean {
    return this.started;
  }

  write(event: SseEvent): void {
    this.start();
    if (!this.res.writableEnded) this.res.write(formatSseEvent(event));
  }

  end(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.started && !this.res.writableEnded) this.res.end();
  }

  private start(): void {
    if (this.started) return;
    this.started = true;
    this.res.status(200);
    this.res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    this.res.setHeader('Cache-Control', 'no-cache, no-transform');
    this.res.setHeader('Connection', 'keep-alive');
    this.res.setHeader('X-Accel-Buffering', 'no');
    this.res.flushHeaders();
    this.heartbeat = setInterval(() => {
      if (!this.res.writableEnded) this.res.write(': keep-alive\n\n');
    }, this.heartbeatMs);
    this.heartbeat.unref();
  }
}
