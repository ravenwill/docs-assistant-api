import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/app.js';
import { answerText, assertContractStream, parseSse } from './helpers/sse.js';

describe('POST /api/chat stub stream (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('streams meta, deltas, citations, usage and done in order with SSE headers', async () => {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/chat')
      .set('Content-Type', 'application/json')
      .set('Accept', 'text/event-stream')
      .send(JSON.stringify({ messages: [{ role: 'user', content: 'How do modules work?' }] }))
      .buffer(true)
      .parse((r, cb) => {
        let data = '';
        r.setEncoding('utf8');
        r.on('data', (chunk: string) => (data += chunk));
        r.on('end', () => cb(null, data));
      })
      .expect(200);

    expect(res.headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-cache, no-transform');
    expect(res.headers['x-accel-buffering']).toBe('no');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const events = parseSse(res.body as string);
    assertContractStream(events);
    expect(events[0]?.event).toBe('meta');
    expect(events.at(-1)?.event).toBe('done');
    expect(answerText(events)).toContain('[1]');
  });
});
