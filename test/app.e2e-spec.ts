import { Public } from '@nestjs/authentication';
import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsInt } from 'class-validator';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

class ProbeDto {
  @IsInt()
  amount!: number;
}

/** Exists only in this test, to exercise the global validation and limits. */
@Public()
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body() body: ProbeDto): ProbeDto {
    return body;
  }
}

describe('App (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('reports ready with a real PostgreSQL connection', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'ok',
      details: { database: { status: 'up' } },
    });
  });

  it('sends security headers and serves the OpenAPI document', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers).not.toHaveProperty('x-powered-by');
    expect(response.body).toHaveProperty(['paths', '/api/health/ready']);
  });

  it('validates bodies and rejects unknown fields', async () => {
    const server = app.getHttpServer();

    await request(server)
      .post('/api/v1/probe')
      .send({ amount: 100 })
      .expect(201, { amount: 100 });
    await request(server)
      .post('/api/v1/probe')
      .send({ amount: 'x' })
      .expect(400);
    await request(server)
      .post('/api/v1/probe')
      .send({ amount: 100, isAdmin: true })
      .expect(400);
  });

  it('limits the requests of one client', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe')
        .send({ amount: 1 });
      statuses.push(response.status);
    }

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});
