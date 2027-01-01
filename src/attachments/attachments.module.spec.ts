import { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk } from '@nestjs/storage';
import { EnvironmentVariables, validateEnv } from '../config/env.validation.js';
import { createDisk } from './attachments.module.js';

const diskWith = (env: Record<string, string>) =>
  createDisk(
    new ConfigService<EnvironmentVariables, true>(
      validateEnv({
        DATABASE_URL: 'postgresql://localhost/savecash',
        JWT_SECRET: 'a-test-secret-with-32-characters!',
        ...env,
      }),
    ),
  );
const BUCKET = {
  S3_BUCKET: 'receipts',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'secret',
};

describe('createDisk', () => {
  it('uses a local directory when there is no bucket', () => {
    expect(diskWith({})).toBeInstanceOf(LocalDisk);
  });

  // Signing a URL is local: nothing goes out to the network.
  it('uses the bucket of AWS, or the one of a compatible service', async () => {
    const aws = diskWith(BUCKET);
    const other = diskWith({ ...BUCKET, S3_ENDPOINT: 'https://s3.example' });

    expect(aws).toBeInstanceOf(S3Disk);
    expect(await aws.signedUrl('a.pdf')).toMatch(
      /^https:\/\/receipts\.s3\.us-east-1\.amazonaws\.com\/a\.pdf\?/,
    );
    expect(await other.signedUrl('a.pdf')).toMatch(
      /^https:\/\/s3\.example\/receipts\/a\.pdf\?/,
    );
  });
});
