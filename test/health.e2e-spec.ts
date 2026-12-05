import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/app.js';

describe('GET /api/health (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('returns ok with the contract shape and a request id', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/health').expect(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body).toMatchObject({ status: 'ok', llmMode: 'fake', model: 'claude-sonnet-5-5' });
    expect(res.body).toHaveProperty('corpus.name', 'nestjs-docs');
    expect(JSON.stringify(res.body)).not.toMatch(/sk-ant|api[_-]?key/i);
  });

  it('reuses a well-formed client request id and replaces a malformed one', async () => {
    const server = ctx.app.getHttpServer();
    const ok = await request(server).get('/api/health').set('X-Request-Id', 'client-id-12345');
    expect(ok.headers['x-request-id']).toBe('client-id-12345');
    const bad = await request(server).get('/api/health').set('X-Request-Id', 'x');
    expect(bad.headers['x-request-id']).not.toBe('x');
  });

  it('answers unknown routes with the not_found envelope', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/nope').expect(404);
    expect(res.body.error).toMatchObject({ code: 'not_found', retryable: false });
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('answers a wrong method on a known route with 405 method_not_allowed', async () => {
    const res = await request(ctx.app.getHttpServer()).post('/api/health').expect(405);
    expect(res.body.error.code).toBe('method_not_allowed');
    expect(res.headers['allow']).toBe('GET');
  });
});
