import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EnvironmentVariables } from '../config/env.validation.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        type: 'postgres' as const,
        url: config.get('DATABASE_URL', { infer: true }),
        poolSize: config.get('DATABASE_POOL_SIZE', { infer: true }),
        autoLoadEntities: true,
        // gen_random_uuid() is built into PostgreSQL: nothing to install.
        uuidExtension: 'pgcrypto' as const,
        installExtensions: false,
        // The schema only changes through migrations.
        synchronize: false,
      }),
    }),
  ],
})
export class DatabaseModule {}
