import { plainToInstance, Transform } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsString,
  IsNotEmpty,
  IsUrl,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const toNumber = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

const usesBucket = ({ S3_BUCKET }: { S3_BUCKET: string }): boolean =>
  S3_BUCKET !== '';

export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(65535)
  PORT: number = 3000;

  @IsUrl({
    protocols: ['postgres', 'postgresql'],
    require_protocol: true,
    require_tld: false,
  })
  DATABASE_URL!: string;

  /** Signs the access tokens. Changing it invalidates the ones in use. */
  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  /** Maximum number of connections each API instance keeps open. */
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  DATABASE_POOL_SIZE: number = 10;

  /** Comma-separated list of origins allowed to call the API from a browser. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray()
  @IsString({ each: true })
  CORS_ORIGINS: string[] = [];

  /** Requests allowed per minute and client. */
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  RATE_LIMIT_PER_MINUTE: number = 100;

  /** Where attachments are kept when there is no `S3_BUCKET`. */
  @IsString()
  @IsNotEmpty()
  UPLOADS_DIR: string = 'uploads';

  /** Bucket for attachments, in AWS S3 or a compatible service. */
  @IsString()
  S3_BUCKET: string = '';

  /** Only for compatible services: AWS doesn't need it. */
  @ValidateIf(({ S3_ENDPOINT }: EnvironmentVariables) => S3_ENDPOINT !== '')
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  S3_ENDPOINT: string = '';

  @ValidateIf(usesBucket)
  @IsNotEmpty()
  @IsString()
  S3_REGION: string = '';

  @ValidateIf(usesBucket)
  @IsNotEmpty()
  @IsString()
  S3_ACCESS_KEY_ID: string = '';

  @ValidateIf(usesBucket)
  @IsNotEmpty()
  @IsString()
  S3_SECRET_ACCESS_KEY: string = '';
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config, {
    exposeDefaultValues: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });

  if (errors.length > 0) {
    // Only names and rules: values can hold credentials.
    const details = errors
      .map(
        (error) =>
          `- ${error.property}: ${Object.values({ ...error.constraints }).join(', ')}`,
      )
      .join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }

  return env;
}
