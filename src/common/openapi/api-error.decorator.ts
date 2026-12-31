import { applyDecorators, HttpStatus } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { EnvelopeError, errorEnvelope } from '../envelope/envelope.js';

export interface ErrorExample extends Partial<EnvelopeError> {
  /** When it happens, in Spanish: the name of the example in Swagger UI. */
  summary: string;
  /** The exact `message` that the API answers. */
  message: string;
}

type Headers = NonNullable<Parameters<typeof ApiResponse>[0]['headers']>;

/** Documents an error status with one example body per cause. */
export function ApiError(
  status: HttpStatus,
  description: string,
  examples: ErrorExample[],
  headers?: Headers,
): MethodDecorator & ClassDecorator {
  return ApiResponse({
    status,
    description,
    ...(headers && { headers }),
    content: {
      'application/json': {
        examples: Object.fromEntries(
          examples.map(({ summary, message, ...error }) => [
            summary,
            { summary, value: errorEnvelope(status, message, error) },
          ]),
        ),
      },
    },
  });
}

/** Documents the 400 of a route with a body. `details` are from a real answer. */
export const ApiInvalidBody = (
  details: string[],
  ...otherExamples: ErrorExample[]
): MethodDecorator & ClassDecorator =>
  ApiError(
    HttpStatus.BAD_REQUEST,
    'El cuerpo no es válido. `error.details` trae una línea por cada problema.',
    [
      {
        summary: 'Campos no válidos',
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details,
      },
      {
        summary: 'Campo que no existe',
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: ['property isAdmin should not exist'],
      },
      ...otherExamples,
    ],
  );

export const ApiRateLimited = (): MethodDecorator & ClassDecorator =>
  ApiError(
    HttpStatus.TOO_MANY_REQUESTS,
    'Se superó el límite de peticiones por minuto. Espera los segundos que indica `Retry-After`.',
    [
      {
        summary: 'Demasiadas peticiones',
        message: 'ThrottlerException: Too Many Requests',
      },
    ],
    {
      'Retry-After': {
        description: 'Segundos que faltan para poder reintentar',
        schema: { type: 'integer', example: 60 },
      },
    },
  );

/** For every route without `@Public()`: shows the padlock and documents the 401. */
export const ApiSession = (): MethodDecorator & ClassDecorator =>
  applyDecorators(
    ApiBearerAuth(),
    ApiError(
      HttpStatus.UNAUTHORIZED,
      'Falta el `accessToken` o no es válido. Si venció, renuévalo en `POST /api/v1/auth/refresh` y repite la petición.',
      [
        {
          summary: 'Sin accessToken',
          message: 'Unauthorized',
          code: 'MISSING_CREDENTIALS',
        },
        { summary: 'accessToken vencido', message: 'token expired' },
        { summary: 'accessToken mal formado', message: 'malformed token' },
      ],
      {
        'WWW-Authenticate': {
          description: 'Esquema esperado y, si se envió un token, su problema',
          schema: {
            type: 'string',
            example:
              'Bearer realm="api", error="invalid_token", error_description="token expired"',
          },
        },
      },
    ),
  );
