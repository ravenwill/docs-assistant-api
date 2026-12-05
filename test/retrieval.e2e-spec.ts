import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/app.js';
import { answerText, assertContractStream, parseSse } from './helpers/sse.js';

describe('corpus, sources and retrieval over HTTP (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });

  const chat = (question: string) =>
    request(ctx.app.getHttpServer())
      .post('/api/chat')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ messages: [{ role: 'user', content: question }] }))
      .buffer(true)
      .parse((r, cb) => {
        let data = '';
        r.setEncoding('utf8');
        r.on('data', (c: string) => (data += c));
        r.on('end', () => cb(null, data));
      });

  it('health reports the loaded corpus', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.corpus.documents).toBeGreaterThan(40);
    expect(res.body.corpus.chunks).toBeGreaterThan(500);
  });

  it('GET /api/sources returns licence, attribution, pinned commit and a sorted source list', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/sources').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.body.corpus).toMatchObject({
      name: 'nestjs-docs',
      license: 'MIT',
      upstreamUrl: 'https://github.com/nestjs/docs.nestjs.com',
    });
    expect(res.body.corpus.upstreamCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(res.body.corpus.attribution).toContain('not affiliated with or endorsed by NestJS');
    const sources = res.body.sources as { id: string }[];
    const ids = sources.map((s) => s.id);
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
    expect(res.body.sources[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        title: expect.any(String),
        url: expect.stringMatching(/^https:\/\/docs\.nestjs\.com\//),
        chunkCount: expect.any(Number),
      }),
    );
  });

  it('streams ranked passages with source links for a covered question', async () => {
    const res = await chat('How do I create a custom guard that checks roles?').expect(200);
    const events = parseSse(res.body as string);
    assertContractStream(events);
    const meta = events[0]!.data as { retrieval: { sources: { sourceId: string; url: string }[] } };
    expect(meta.retrieval.sources.length).toBeGreaterThan(0);
    expect(meta.retrieval.sources.some((s) => s.sourceId === 'guards')).toBe(true);
    const citations = events.filter((e) => e.event === 'citation');
    expect(citations.length).toBeGreaterThan(0);
    expect(citations.length).toBeLessThanOrEqual(meta.retrieval.sources.length);
    expect(answerText(events)).toContain('[1]');
  });

  it('refuses an unrelated question through the threshold gate with no citations', async () => {
    const res = await chat('What is the capital of France?').expect(200);
    const events = parseSse(res.body as string);
    assertContractStream(events);
    expect(events.some((e) => e.event === 'citation')).toBe(false);
    expect((events[0]!.data as { model: string }).model).toBe('none');
    expect(events.at(-1)!.data).toMatchObject({
      finishReason: 'refused',
      refusalReason: 'no_sources',
      citedSourceIds: [],
    });
  });
});
