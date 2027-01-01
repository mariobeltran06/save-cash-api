import { DataSource } from 'typeorm';
import cliDataSource from '../src/database/data-source.js';
import { filesOf, load } from './source-classes.js';

const DATABASE = 'savecash_migrations_test';

/** In a database of its own, because the other tests need their tables. */
describe('Migrations (e2e)', () => {
  let admin: DataSource;
  let database: DataSource;

  beforeAll(async () => {
    if (cliDataSource.options.type !== 'postgres') throw new Error('Not SQL');
    const { options } = cliDataSource;
    admin = await new DataSource({
      ...options,
      entities: [],
      migrations: [],
    }).initialize();
    await admin.query(`DROP DATABASE IF EXISTS "${DATABASE}"`);
    await admin.query(`CREATE DATABASE "${DATABASE}"`);

    const url = new URL(options.url ?? '');
    url.pathname = `/${DATABASE}`;
    database = await new DataSource({
      ...options,
      url: url.href,
      entities: await load(filesOf('', '.entity.ts')),
      migrations: await load(filesOf('database/migrations', '.ts')),
    }).initialize();
  });

  afterAll(async () => {
    await database.destroy();
    await admin.query(`DROP DATABASE "${DATABASE}"`);
    await admin.destroy();
  });

  const tables = () =>
    database.query<{ name: string }[]>(
      `SELECT "table_name" AS "name" FROM "information_schema"."tables"
       WHERE "table_schema" = 'public' AND "table_name" <> 'migrations'`,
    );
  const types = () =>
    database.query<unknown[]>(
      `SELECT FROM "pg_type" WHERE "typtype" = 'e'
         AND "typnamespace" = 'public'::regnamespace`,
    );

  it('goes up to what the entities say, and all the way back', async () => {
    const files = filesOf('database/migrations', '.ts');

    expect(await database.runMigrations()).toHaveLength(files.length);
    const { upQueries } = await database.driver.createSchemaBuilder().log();
    expect(upQueries.map(({ query }) => query)).toEqual([]);

    for (let left = files.length; left > 0; left--) {
      await database.undoLastMigration();
    }
    expect(await tables()).toEqual([]);
    expect(await types()).toEqual([]);

    // And up again, so that going back left nothing in the way.
    expect(await database.runMigrations()).toHaveLength(files.length);
  });
});
