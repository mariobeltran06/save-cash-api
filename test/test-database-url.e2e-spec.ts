import { testDatabaseUrl } from './test-database-url.js';

describe('testDatabaseUrl', () => {
  const app = 'postgresql://savecash:savecash@localhost:5432/savecash';
  const tests = 'postgresql://savecash:savecash@localhost:5432/other_test';

  it('reads TEST_DATABASE_URL, or else the one of docker compose', () => {
    expect(
      testDatabaseUrl({ DATABASE_URL: app, TEST_DATABASE_URL: tests }),
    ).toBe(tests);
    expect(
      testDatabaseUrl({ DATABASE_URL: app, TEST_DATABASE_URL: '' }),
    ).toMatch(/\/savecash_test$/);
  });

  it.each([app, 'postgres://someone@127.0.0.1/savecash?sslmode=disable'])(
    'refuses the database of the app: %s',
    (url) => {
      expect(() =>
        testDatabaseUrl({ DATABASE_URL: app, TEST_DATABASE_URL: url }),
      ).toThrow('are the same database');
    },
  );
});
