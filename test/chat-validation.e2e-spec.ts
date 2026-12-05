import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/app.js';

describe('POST /api/chat request validation (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });

  const post = (body: unknown) =>
    request(ctx.app.getHttpServer())
      .post('/api/chat')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(body));

  it.each([
    ['empty body', {}],
    ['empty messages', { messages: [] }],
    ['empty content', { messages: [{ role: 'user', content: '   ' }] }],
    ['wrong type for content', { messages: [{ role: 'user', content: 42 }] }],
    ['unknown role', { messages: [{ role: 'system', content: 'hi' }] }],
    ['last message from assistant', { messages: [{ role: 'assistant', content: 'hi' }] }],
    ['unknown top-level key', { messages: [{ role: 'user', content: 'hi' }], extra: 1 }],
    ['unknown message key', { messages: [{ role: 'user', content: 'hi', name: 'x' }] }],
    ['NUL character', { messages: [{ role: 'user', content: 'hi\u0000there' }] }],
    [
      'too many messages',
      { messages: Array.from({ length: 11 }, () => ({ role: 'user', content: 'hi' })) },
    ],
  ])('rejects %s with 400 invalid_request and the envelope', async (_name, body) => {
    const res = await post(body).expect(400);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error).toMatchObject({ code: 'invalid_request', retryable: false });
    expect(res.body.error.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('rejects an over-long question (AC-1.5) with a readable, value-free message', async () => {
    const res = await post({
      messages: [
        { role: 'user', content: 'ok' },
        { role: 'assistant', content: 'ok' },
        { role: 'user', content: 'a'.repeat(501) },
      ],
    }).expect(400);
    expect(res.body.error.message).toBe('messages[2].content must be at most 500 characters.');
    expect(res.body.error.details).toEqual([{ path: 'messages.2.content', issue: 'too_big' }]);
  });

  it('rejects an assistant history message over 2000 characters', async () => {
    const res = await post({
      messages: [
        { role: 'user', content: 'ok' },
        { role: 'assistant', content: 'a'.repeat(2001) },
        { role: 'user', content: 'ok' },
      ],
    }).expect(400);
    expect(res.body.error.message).toBe('messages[1].content must be at most 2000 characters.');
  });

  it('rejects malformed JSON with 400 invalid_request', async () => {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/chat')
      .set('Content-Type', 'application/json')
      .send('{"messages": [')
      .expect(400);
    expect(res.body.error.code).toBe('invalid_request');
  });

  it('rejects bodies over 32 KB with 413 payload_too_large', async () => {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/chat')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ messages: [{ role: 'user', content: 'a'.repeat(40_000) }] }))
      .expect(413);
    expect(res.body.error.code).toBe('payload_too_large');
  });

  it('rejects a non-JSON content type with 415', async () => {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/chat')
      .set('Content-Type', 'text/plain')
      .send('hello')
      .expect(415);
    expect(res.body.error.code).toBe('unsupported_media_type');
  });

  it('accepts the maximum allowed message length', async () => {
    await post({
      messages: [
        { role: 'user', content: 'ok' },
        { role: 'assistant', content: 'a'.repeat(2000) },
        { role: 'user', content: 'a'.repeat(500) },
      ],
    }).expect(200);
  });
});
