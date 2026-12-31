import { Public } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  HttpStatus,
  INestApplication,
  Post,
} from '@nestjs/common';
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

  @Get('crash')
  crash(): never {
    throw new Error('secret detail');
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
      success: true,
      statusCode: 200,
      data: { status: 'ok', details: { database: { status: 'up' } } },
    });
  });

  it('sends security headers and serves the OpenAPI document', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers).not.toHaveProperty('x-powered-by');
    expect(response.body).toHaveProperty(['paths', '/api/health/ready']);
    // Controllers declare only their data, and the document shows the envelope.
    expect(response.body).toHaveProperty(
      [
        'paths',
        '/api/v1/users/me',
        'get',
        'responses',
        '200',
        'content',
        'application/json',
        'schema',
        'properties',
        'data',
      ],
      { $ref: '#/components/schemas/UserResponseDto' },
    );
  });

  it('validates bodies and rejects unknown fields', async () => {
    const server = app.getHttpServer();

    await request(server)
      .post('/api/v1/probe')
      .send({ amount: 100 })
      .expect(201, {
        success: true,
        statusCode: 201,
        message: 'Created',
        data: { amount: 100 },
        meta: null,
        error: null,
      });
    await request(server)
      .post('/api/v1/probe')
      .send({ amount: 'x' })
      .expect(400, {
        success: false,
        statusCode: 400,
        message: 'Validation failed',
        data: null,
        meta: null,
        error: {
          code: 'VALIDATION_ERROR',
          details: ['amount must be an integer number'],
        },
      });
    await request(server)
      .post('/api/v1/probe')
      .send({ amount: 100, isAdmin: true })
      .expect(400);
  });

  it('keeps the envelope for errors outside the handlers', async () => {
    const server = app.getHttpServer();
    const responses = [
      await request(server).get('/nowhere'),
      await request(server).get('/api/v1/nowhere'),
      await request(server)
        .post('/api/v1/probe')
        .type('json')
        .send('{"amount":'),
      await request(server)
        .post('/api/v1/probe')
        .send({ amount: 'x'.repeat(200_000) }),
      await request(server).get('/api/v1/probe/crash'),
    ];

    expect(responses.map(({ status }) => status)).toEqual([
      404, 404, 400, 413, 500,
    ]);
    for (const { status, body } of responses) {
      expect(body).toEqual({
        success: false,
        statusCode: status,
        message: expect.any(String) as string,
        data: null,
        meta: null,
        error: { code: HttpStatus[status], details: [] },
      });
    }
    expect(responses[4]?.text).not.toContain('secret detail');
  });

  it('limits the requests of one client', async () => {
    const statuses: number[] = [];
    let last: unknown;
    for (let i = 0; i < 6; i++) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe')
        .send({ amount: 1 });
      statuses.push(response.status);
      last = response.body;
    }

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    expect(last).toMatchObject({
      success: false,
      statusCode: 429,
      meta: null,
      error: { code: 'TOO_MANY_REQUESTS' },
    });
  });
});
