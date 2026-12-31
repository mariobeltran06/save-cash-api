import {
  Controller,
  Get,
  INestApplication,
  Logger,
  Post,
  Query,
  StreamableFile,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  DocumentBuilder,
  SwaggerModule,
} from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { PageQueryDto } from '../pagination/page-query.dto.js';
import { Page } from '../pagination/page.js';
import { EnvelopeFilter } from './envelope.filter.js';
import { EnvelopeInterceptor } from './envelope.interceptor.js';
import { documentEnvelope } from './envelope.openapi.js';

@Controller()
class ProbeController {
  @Get('text')
  @ApiOkResponse({ type: String })
  @ApiNotFoundResponse({ description: 'No existe' })
  text(): string {
    return 'hi';
  }

  @Get('list')
  list(@Query() { limit }: PageQueryDto): Page<string> {
    const meta = { limit, nextCursor: null, hasMore: false };
    return new Page([1, 2], meta).map((item) => `item ${String(item)}`);
  }

  @Get('file')
  file(): StreamableFile {
    return new StreamableFile(Buffer.from('a,b'), { type: 'text/csv' });
  }

  @Get('crash')
  crash(): never {
    throw new Error('secret detail');
  }

  @Post('body')
  body(): void {
    return;
  }
}

describe('envelope over HTTP', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
        { provide: APP_FILTER, useClass: EnvelopeFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('wraps plain text and empty results as JSON', async () => {
    const text = await request(app.getHttpServer()).get('/text').expect(200);
    const empty = await request(app.getHttpServer()).post('/body').expect(201);

    expect(text.body).toMatchObject({ success: true, data: 'hi' });
    expect(empty.body).toMatchObject({ statusCode: 201, data: null });
  });

  it('puts the items of a page in data and its position in meta', async () => {
    const response = await request(app.getHttpServer()).get('/list?limit=5');

    expect(response.body).toEqual({
      success: true,
      statusCode: 200,
      message: 'OK',
      data: ['item 1', 'item 2'],
      meta: { limit: 5, nextCursor: null, hasMore: false },
      error: null,
    });
  });

  it('sends files untouched', async () => {
    const { text } = await request(app.getHttpServer()).get('/file');

    expect(text).toBe('a,b');
  });

  it('logs the cause of a crash and hides it from the client', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();

    const response = await request(app.getHttpServer()).get('/crash');

    expect(response.body).toEqual({
      success: false,
      statusCode: 500,
      message: 'Internal server error',
      data: null,
      meta: null,
      error: { code: 'INTERNAL_SERVER_ERROR', details: [] },
    });
    expect(log).toHaveBeenCalledWith(new Error('secret detail'));
    log.mockRestore();
  });

  it('reports a body over the size limit', async () => {
    const response = await request(app.getHttpServer())
      .post('/body')
      .send({ text: 'x'.repeat(200_000) })
      .expect(413);

    expect(response.body).toMatchObject({
      error: { code: 'PAYLOAD_TOO_LARGE' },
    });
  });

  it('documents the envelope of each response', () => {
    const document = documentEnvelope(
      SwaggerModule.createDocument(app, new DocumentBuilder().build()),
    );

    const schema = ['content', 'application/json', 'schema'];
    const responses = document.paths['/text']?.get?.responses;
    expect(responses).toHaveProperty(
      ['200', ...schema, 'properties', 'data', 'type'],
      'string',
    );
    for (const status of ['404', 'default']) {
      expect(responses).toHaveProperty([status, ...schema], {
        $ref: '#/components/schemas/ErrorEnvelope',
      });
    }
  });
});
