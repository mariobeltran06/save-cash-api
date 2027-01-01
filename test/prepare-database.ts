import { Client } from 'pg';
import { DataSource } from 'typeorm';
import type { TestProject } from 'vitest/node';
import { filesOf, load } from './source-classes.js';

const MISSING_DATABASE = '3D000';

const exists = async (url: string): Promise<boolean> => {
  const client = new Client({ connectionString: url });

  try {
    await client.connect();
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === MISSING_DATABASE) return false;
    throw new Error(
      'The e2e tests could not connect to TEST_DATABASE_URL. Is PostgreSQL running? (docker compose up -d)',
      { cause: error },
    );
  } finally {
    await client.end();
  }
};

const create = async (url: string): Promise<void> => {
  const server = new URL(url);
  const name = decodeURIComponent(server.pathname.slice(1));
  server.pathname = '/postgres';
  const client = new Client({ connectionString: server.href });

  await client.connect();
  try {
    await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
};

/** Once per run: the database of the tests, with every migration applied. */
export default async function prepareDatabase({
  config,
}: TestProject): Promise<void> {
  const { DATABASE_URL: url = '' } = config.env;
  if (!(await exists(url))) await create(url);

  const database = await new DataSource({
    type: 'postgres',
    url,
    migrations: await load(filesOf('database/migrations', '.ts')),
    uuidExtension: 'pgcrypto',
    installExtensions: false,
  }).initialize();
  try {
    await database.runMigrations();
  } finally {
    await database.destroy();
  }
}
