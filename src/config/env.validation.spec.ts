import { NodeEnv, validateEnv } from './env.validation.js';

const DATABASE_URL = 'postgresql://user:s3cret@localhost:5432/savecash';
const JWT_SECRET = 'a-test-secret-with-32-characters!';
const REQUIRED = { DATABASE_URL, JWT_SECRET };

describe('validateEnv', () => {
  it('applies defaults when only the required variables are set', () => {
    expect(validateEnv(REQUIRED)).toMatchObject({
      NODE_ENV: NodeEnv.Development,
      PORT: 3000,
      DATABASE_URL,
      DATABASE_POOL_SIZE: 10,
      CORS_ORIGINS: [],
      RATE_LIMIT_PER_MINUTE: 100,
      UPLOADS_DIR: 'uploads',
      S3_BUCKET: '',
    });
  });

  it('converts numbers and lists', () => {
    const env = validateEnv({
      ...REQUIRED,
      PORT: '8080',
      CORS_ORIGINS: 'https://a.example, https://b.example,',
    });

    expect(env.PORT).toBe(8080);
    expect(env.CORS_ORIGINS).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it('keeps what already comes as a number or a list', () => {
    const CORS_ORIGINS = ['https://a.example'];
    const env = validateEnv({ ...REQUIRED, PORT: 8080, CORS_ORIGINS });

    expect(env).toMatchObject({ PORT: 8080, CORS_ORIGINS });
  });

  it.each([
    ['DATABASE_URL', { JWT_SECRET }],
    ['DATABASE_URL', { DATABASE_URL: 'mysql://localhost/db' }],
    ['JWT_SECRET', { DATABASE_URL }],
    ['JWT_SECRET', { DATABASE_URL, JWT_SECRET: 'too-short' }],
    ['PORT', { ...REQUIRED, PORT: 'abc' }],
    ['PORT', { ...REQUIRED, PORT: '70000' }],
    ['S3_REGION', { ...REQUIRED, S3_BUCKET: 'receipts' }],
    ['S3_ACCESS_KEY_ID', { ...REQUIRED, S3_BUCKET: 'receipts' }],
    ['S3_ENDPOINT', { ...REQUIRED, S3_ENDPOINT: 'not a url' }],
    ['NODE_ENV', { ...REQUIRED, NODE_ENV: 'staging' }],
  ])('rejects an invalid %s', (name, config) => {
    expect(() => validateEnv(config)).toThrow(name);
  });

  it('never prints the rejected values', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'mysql://user:s3cret@localhost/db',
        JWT_SECRET: 's3cret',
      }),
    ).toThrow(/^(?!.*s3cret).*$/s);
  });
});
