import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation.js';

/** Used only by the TypeORM CLI (`npm run migration:*`), from `dist/`. */
export default new DataSource({
  type: 'postgres',
  url: validateEnv(process.env).DATABASE_URL,
  entities: [`${import.meta.dirname}/../**/*.entity.js`],
  migrations: [`${import.meta.dirname}/migrations/*.js`],
  uuidExtension: 'pgcrypto',
  installExtensions: false,
  synchronize: false,
});
