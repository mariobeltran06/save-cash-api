import { createHmac } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AuthResponseDto } from '../src/auth/dto/auth-response.dto.js';
import {
  ErrorEnvelope,
  SuccessEnvelope,
} from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { User } from '../src/users/user.entity.js';

const ANA = {
  name: 'Ana Pérez',
  email: 'ana@example.com',
  password: 'una frase larga y facil',
};

const authData = ({ body }: Response): AuthResponseDto => {
  const { data } = body as SuccessEnvelope<AuthResponseDto>;
  if (!data) throw new Error('The response has no data');
  return data;
};

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/v1/auth/${path}`).send(body);
  const me = (accessToken: string) =>
    request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
  const register = async (): Promise<AuthResponseDto> => {
    const response = await post('register', ANA).expect(201);
    return authData(response);
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordHasher)
      .useValue(new PasswordHasher({ logN: 10 }))
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();
  });

  afterEach(async () => {
    await app.close();
  });

  it('registers, signs in and reads the profile', async () => {
    const registered = await register();
    expect(registered.user).toMatchObject({
      name: ANA.name,
      email: ANA.email,
    });

    const login = await post('login', {
      email: ' ANA@Example.com ',
      password: ANA.password,
    }).expect(200);
    const { accessToken } = authData(login);

    const profile = await me(accessToken).expect(200);
    // The exact body: no password hash.
    expect(profile.body).toEqual({
      success: true,
      statusCode: 200,
      message: 'OK',
      data: registered.user,
      meta: null,
      error: null,
    });
  });

  it('accepts an email once, even in simultaneous sign-ups', async () => {
    const responses = await Promise.all([
      post('register', ANA),
      post('register', { ...ANA, email: 'ANA@example.com' }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it.each([
    { ...ANA, email: 'not-an-email' },
    { ...ANA, password: 'too-short' },
    { ...ANA, name: '   ' },
    { ...ANA, name: 'nul\u0000' },
    { name: ANA.name, email: ANA.email },
  ])('rejects invalid sign-up data %#', async (body) => {
    const { status } = await post('register', body);
    expect(status).toBe(400);
  });

  it('answers a wrong password and an unknown email alike', async () => {
    await register();

    const wrong = await post('login', {
      email: ANA.email,
      password: 'otra frase larga',
    }).expect(401);
    const unknown = await post('login', {
      email: 'nobody@example.com',
      password: ANA.password,
    }).expect(401);

    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body).toEqual({
      success: false,
      statusCode: 401,
      message: 'Invalid email or password',
      data: null,
      meta: null,
      error: { code: 'UNAUTHORIZED', details: [] },
    });
  });

  it('closes private routes without a valid token', async () => {
    const anonymous = await request(app.getHttpServer()).get(
      '/api/v1/users/me',
    );
    const invalid = await me('not.a.token');

    expect(anonymous.status).toBe(401);
    expect((anonymous.body as ErrorEnvelope).error.code).toBe(
      'MISSING_CREDENTIALS',
    );
    expect(invalid.status).toBe(401);
  });

  it('rejects a token that is well signed but names nobody', async () => {
    const { accessToken } = await register();
    const [header = '', payload = ''] = accessToken.split('.');
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString(),
    ) as object;
    const sign = (body: object): string => {
      const data = Buffer.from(JSON.stringify(body)).toString('base64url');
      const signature = createHmac('sha256', process.env.JWT_SECRET ?? '')
        .update(`${header}.${data}`)
        .digest('base64url');
      return `${header}.${data}.${signature}`;
    };

    // The same claims signed here are valid, so only the name is missing.
    expect((await me(sign(claims))).status).toBe(200);
    const nobody = await me(sign({ ...claims, sub: undefined }));
    expect(nobody.status).toBe(401);
  });

  it('rejects the token of a deleted user', async () => {
    const { accessToken } = await register();
    await app.get(DataSource).getRepository(User).deleteAll();

    const { status } = await me(accessToken);
    expect(status).toBe(401);
  });

  it('renews a session, and ends it when a spent token comes back', async () => {
    const { refreshToken } = await register();

    const renewed = await post('refresh', { refreshToken }).expect(200);
    const next = authData(renewed);
    await me(next.accessToken).expect(200);

    const reused = await post('refresh', { refreshToken });
    const successor = await post('refresh', {
      refreshToken: next.refreshToken,
    });
    expect(reused.status).toBe(401);
    expect(successor.status).toBe(401);
  });

  it('signs out', async () => {
    const { refreshToken } = await register();

    await post('logout', { refreshToken }).expect(200, {
      success: true,
      statusCode: 200,
      message: 'OK',
      data: null,
      meta: null,
      error: null,
    });
    const { status } = await post('refresh', { refreshToken });
    expect(status).toBe(401);
    await post('logout', { refreshToken: 'unknown' }).expect(200);
  });

  it('limits password attempts', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const { status } = await post('login', {
        email: ANA.email,
        password: ANA.password,
      });
      statuses.push(status);
    }

    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses[10]).toBe(429);
  });
});
