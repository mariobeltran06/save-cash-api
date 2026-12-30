import {
  AuthenticationStorage,
  RefreshTokenStore,
} from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { PostgresRefreshTokenStore } from '../src/auth/refresh-token.store.js';
import { User } from '../src/users/user.entity.js';

const PREFIX = 'user-';

/** The suite makes up user ids (`user-<uuid>`); the table needs real users. */
function withUsers(
  store: RefreshTokenStore,
  database: DataSource,
): RefreshTokenStore {
  const users = database.getRepository(User);
  return {
    getRefreshToken: async (id) => {
      const record = await store.getRefreshToken(id);
      return record && { ...record, userId: PREFIX + record.userId };
    },
    saveRefreshToken: async (record) => {
      const id = record.userId.slice(PREFIX.length);
      await users
        .createQueryBuilder()
        .insert()
        .values({ id, name: id, email: `${id}@example.com`, passwordHash: '-' })
        .orIgnore()
        .execute();
      await store.saveRefreshToken({ ...record, userId: id });
    },
    markRefreshTokenUsed: (id, at) => store.markRefreshTokenUsed(id, at),
    revokeRefreshTokenFamily: (id) => store.revokeRefreshTokenFamily(id),
    isRefreshTokenFamilyRevoked: (id) => store.isRefreshTokenFamilyRevoked(id),
    revokeUserRefreshTokens: (userId) =>
      store.revokeUserRefreshTokens(userId.slice(PREFIX.length)),
  };
}

describe('PostgresRefreshTokenStore (e2e)', () => {
  let app: INestApplication;
  let store: RefreshTokenStore;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    store = withUsers(app.get(PostgresRefreshTokenStore), app.get(DataSource));
  });

  afterAll(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
  });

  it('is the store the application uses', () => {
    expect(app.get(AuthenticationStorage).refreshTokens).toBe(
      app.get(PostgresRefreshTokenStore),
    );
  });

  const cases = authenticationStoreContract(() => ({ refreshTokens: store }), {
    contracts: ['refreshTokens'],
    concurrent: true,
  });

  it.each(cases)('$name', async (storeCase) => {
    await expect(storeCase.run()).resolves.toBeUndefined();
  });
});
