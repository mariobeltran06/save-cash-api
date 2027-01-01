import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, StorageModule } from '@nestjs/storage';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EnvironmentVariables } from '../config/env.validation.js';
import { Attachment } from './attachment.entity.js';
import { AttachmentsService } from './attachments.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Attachment]),
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        disks: { attachments: createDisk(config) },
      }),
    }),
  ],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}

/** A bucket if there is one configured; if not, a local directory. */
export function createDisk(
  config: ConfigService<EnvironmentVariables, true>,
): S3Disk | LocalDisk {
  const bucket = config.get('S3_BUCKET', { infer: true });
  if (!bucket) {
    return new LocalDisk({ root: config.get('UPLOADS_DIR', { infer: true }) });
  }
  const endpoint = config.get('S3_ENDPOINT', { infer: true });
  return new S3Disk({
    bucket,
    region: config.get('S3_REGION', { infer: true }),
    credentials: {
      accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }),
      secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
    },
    // Every S3-compatible service accepts the bucket in the path.
    ...(endpoint && { endpoint, forcePathStyle: true }),
    timeout: '30s',
  });
}
