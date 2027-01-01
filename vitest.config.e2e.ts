import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: 'e2e',
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // The files share one database.
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      RATE_LIMIT_PER_MINUTE: '5',
      JWT_SECRET: 'e2e-only-secret-with-32-characters',
      UPLOADS_DIR: join(tmpdir(), 'savecash-e2e-uploads'),
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        'postgresql://savecash:savecash@localhost:5432/savecash_test',
    },
  },
});
