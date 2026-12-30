import { NodeEnv, validateEnv } from './env.validation.js';

const DATABASE_URL = 'postgresql://user:s3cret@localhost:5432/savecash';

describe('validateEnv', () => {
  it('applies defaults when only the required variables are set', () => {
    expect(validateEnv({ DATABASE_URL })).toMatchObject({
      NODE_ENV: NodeEnv.Development,
      PORT: 3000,
      DATABASE_URL,
      DATABASE_POOL_SIZE: 10,
      CORS_ORIGINS: [],
      RATE_LIMIT_PER_MINUTE: 100,
    });
  });

  it('converts numbers and lists', () => {
    const env = validateEnv({
      DATABASE_URL,
      PORT: '8080',
      CORS_ORIGINS: 'https://a.example, https://b.example,',
    });

    expect(env.PORT).toBe(8080);
    expect(env.CORS_ORIGINS).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it.each([
    ['DATABASE_URL', {}],
    ['DATABASE_URL', { DATABASE_URL: 'mysql://localhost/db' }],
    ['PORT', { DATABASE_URL, PORT: 'abc' }],
    ['PORT', { DATABASE_URL, PORT: '70000' }],
    ['NODE_ENV', { DATABASE_URL, NODE_ENV: 'staging' }],
  ])('rejects an invalid %s', (name, config) => {
    expect(() => validateEnv(config)).toThrow(name);
  });

  it('never prints the rejected values', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'mysql://user:s3cret@localhost/db' }),
    ).toThrow(/^(?!.*s3cret).*$/s);
  });
});
