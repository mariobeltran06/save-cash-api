import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const DEFAULT_URL =
  'postgresql://savecash:savecash@localhost:5432/savecash_test';
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Which database a URL opens, however its user or local host are written. */
const databaseOf = (url: string): string => {
  const { hostname, port, pathname } = new URL(url);
  const host = LOCAL_HOSTS.includes(hostname) ? 'localhost' : hostname;

  return `${host}:${port || '5432'}${pathname}`;
};

/** The variables of `.env`, where the ones of the shell win. */
export const readEnv = (path = '.env'): NodeJS.Dict<string> => ({
  ...(existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {}),
  ...process.env,
});

/** The e2e tests delete every user, so they never get the database of the app. */
export const testDatabaseUrl = ({
  TEST_DATABASE_URL,
  DATABASE_URL,
}: NodeJS.Dict<string>): string => {
  const url =
    TEST_DATABASE_URL?.trim() === ''
      ? DEFAULT_URL
      : (TEST_DATABASE_URL ?? DEFAULT_URL);

  if (DATABASE_URL && databaseOf(url) === databaseOf(DATABASE_URL)) {
    throw new Error(
      'TEST_DATABASE_URL and DATABASE_URL are the same database. The e2e tests delete its data: use another one for TEST_DATABASE_URL.',
    );
  }

  return url;
};
