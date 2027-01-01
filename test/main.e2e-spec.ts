import { INestApplication, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types.js';

/** Starts the real entry point, as `npm run start:prod` does. */
describe('main (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    vi.stubEnv('NODE_ENV', 'production');
    // Any free one.
    vi.stubEnv('PORT', '0');
    Logger.overrideLogger(['error']);
    const create = vi.spyOn(NestFactory, 'create');
    await import('../src/main.js');
    app = (await create.mock.results[0]?.value) as INestApplication<App>;
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('listens with the global setup, and without the docs', async () => {
    const url = await app.getUrl();

    const live = await request(url).get('/api/health/live').expect(200);
    expect(live.body).toMatchObject({ success: true });
    await request(url).get('/docs').expect(404);
    await request(url).get('/docs-json').expect(404);
  });
});
