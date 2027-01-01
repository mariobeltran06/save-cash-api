import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { CountryResponseDto } from '../src/countries/dto/country-response.dto.js';
import { User } from '../src/users/user.entity.js';

describe('Countries (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();
  });

  afterAll(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
  });

  it('lists all of them at once, in Spanish order, with a session', async () => {
    const { id } = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name: 'ana', email: 'ana@example.com', passwordHash: '-' });
    const { accessToken } = await app.get(TokenService).issue(id);
    const get = () => request(app.getHttpServer()).get('/api/v1/countries');

    expect((await get()).status).toBe(401);
    const all = await get().set('Authorization', `Bearer ${accessToken}`);
    const { data, meta } = all.body as SuccessEnvelope<CountryResponseDto[]>;
    expect(meta).toBeNull();
    expect(data).toHaveLength(249);
    expect(data).toContainEqual({ code: 'SV', name: 'El Salvador' });
    const names = (data ?? []).map(({ name }) => name);
    expect(names).toEqual(names.toSorted(new Intl.Collator('es').compare));
  });
});
