import {
  eventSchemas,
  isValidEventSequence,
  type SseEventName,
} from '../../src/chat/sse-events.js';

export interface ParsedEvent {
  event: string;
  data: unknown;
}

/** Mirrors the client parsing rules of contract section 6 (comments and unknown lines ignored). */
export function parseSse(raw: string): ParsedEvent[] {
  const events: ParsedEvent[] = [];
  for (const block of raw.replace(/\r\n/g, '\n').split('\n\n')) {
    let event = '';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith(':') || line === '') continue;
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (event !== '' && data !== '') events.push({ event, data: JSON.parse(data) as unknown });
  }
  return events;
}

/** Asserts every payload matches its zod schema and the event order is allowed. */
export function assertContractStream(events: readonly ParsedEvent[]): void {
  expect(isValidEventSequence(events.map((e) => e.event))).toBe(true);
  for (const { event, data } of events) {
    const schema = eventSchemas[event as SseEventName];
    expect(schema, `unknown event ${event}`).toBeDefined();
    const result = schema.safeParse(data);
    expect(result.success, `${event}: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  }
}

export function answerText(events: readonly ParsedEvent[]): string {
  return events
    .filter((e) => e.event === 'delta')
    .map((e) => (e.data as { text: string }).text)
    .join('');
}
