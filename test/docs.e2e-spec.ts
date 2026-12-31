import { PasswordHasher } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AuthResponseDto } from '../src/auth/dto/auth-response.dto.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { User } from '../src/users/user.entity.js';

interface Documented {
  summary?: string;
  description?: string;
  tags?: string[];
  responses: Record<
    string,
    {
      description: string;
      content: Record<
        string,
        { examples?: Record<string, { value: unknown }> } | undefined
      >;
    }
  >;
}

interface DocumentedSchema {
  properties?: Record<string, { description?: string; $ref?: string }>;
}

const ANA = {
  name: 'Ana Pérez',
  email: 'ana@example.com',
  password: 'una frase larga y facil',
};

describe('Documentation (e2e)', () => {
  let app: INestApplication<App>;
  let document: OpenAPIObject;
  let operations: Map<string, Documented>;

  const post = (path: string, body: object): Promise<Response> =>
    request(app.getHttpServer()).post(`/api/v1/auth/${path}`).send(body);

  /** The bodies documented for the route and status of a real response. */
  const examplesFor = (route: string, { status }: Response): unknown[] => {
    const documented = operations.get(route)?.responses[status];
    const { examples = {} } = documented?.content['application/json'] ?? {};
    return Object.values(examples).map(({ value }) => value);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();

    const response = await request(app.getHttpServer()).get('/docs-json');
    document = response.body as OpenAPIObject;
    operations = new Map(
      Object.entries(document.paths).flatMap(([path, methods]) =>
        Object.entries(methods as Record<string, Documented>).map(
          ([method, operation]) =>
            [`${method.toUpperCase()} ${path}`, operation] as const,
        ),
      ),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('explains every module, route, response and field', () => {
    const modules = new Set(
      document.tags?.filter((tag) => tag.description).map(({ name }) => name),
    );
    const missing: string[] = [];

    for (const [route, operation] of operations) {
      if (!operation.summary) missing.push(`${route}: summary`);
      if (!operation.description) missing.push(`${route}: description`);
      if (!operation.tags?.every((tag) => modules.has(tag))) {
        missing.push(`${route}: module`);
      }
      for (const [status, response] of Object.entries(operation.responses)) {
        if (!response.description) missing.push(`${route}: ${status}`);
      }
    }
    const schemas = Object.entries(document.components?.schemas ?? {});
    for (const [name, schema] of schemas) {
      const { properties = {} } = schema as DocumentedSchema;
      for (const [field, { description }] of Object.entries(properties)) {
        if (!description) missing.push(`${name}.${field}`);
      }
    }

    expect(operations.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('shows the errors that the API really answers', async () => {
    const registered = await post('register', ANA);
    const { data } = registered.body as SuccessEnvelope<AuthResponseDto>;
    const refreshToken = data?.refreshToken;
    await post('refresh', { refreshToken });
    const me = request(app.getHttpServer());

    const answers: [string, Response][] = [
      ['POST /api/v1/auth/register', await post('register', ANA)],
      [
        'POST /api/v1/auth/register',
        await post('register', { name: '', email: 'x', password: 'corta' }),
      ],
      [
        'POST /api/v1/auth/register',
        await post('register', { ...ANA, isAdmin: true }),
      ],
      ['POST /api/v1/auth/login', await post('login', {})],
      [
        'POST /api/v1/auth/login',
        await post('login', { ...ANA, name: undefined, password: 'otra' }),
      ],
      ['POST /api/v1/auth/refresh', await post('refresh', {})],
      ['POST /api/v1/auth/refresh', await post('refresh', { refreshToken })],
      [
        'POST /api/v1/auth/refresh',
        await post('refresh', { refreshToken: 'x' }),
      ],
      ['POST /api/v1/auth/logout', await post('logout', {})],
      ['GET /api/v1/users/me', await me.get('/api/v1/users/me')],
      [
        'GET /api/v1/users/me',
        await me.get('/api/v1/users/me').set('Authorization', 'Bearer x'),
      ],
    ];
    // The e2e limit is 5 requests per minute: these were 4 before.
    await post('refresh', {});
    answers.push(['POST /api/v1/auth/refresh', await post('refresh', {})]);

    expect(answers.map(([, { status }]) => status)).toEqual([
      409, 400, 400, 400, 401, 400, 401, 401, 400, 401, 401, 429,
    ]);
    for (const [route, response] of answers) {
      expect(examplesFor(route, response)).toContainEqual(response.body);
    }
  });
});
