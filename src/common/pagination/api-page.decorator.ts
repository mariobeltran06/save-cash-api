import { applyDecorators, HttpStatus, Type } from '@nestjs/common';
import { ApiExtension, ApiExtraModels, ApiOkResponse } from '@nestjs/swagger';
import { PAGINATED } from '../envelope/envelope.openapi.js';
import { ApiError } from '../openapi/api-error.decorator.js';
import { PageMeta } from './page.js';

/** Documents a route that returns `Page<item>`: its 200, `meta` and its 400. */
export const ApiPage = (item: Type, description: string): MethodDecorator =>
  applyDecorators(
    ApiExtraModels(PageMeta),
    ApiExtension(PAGINATED, true),
    ApiOkResponse({ description, type: item, isArray: true }),
    ApiError(
      HttpStatus.BAD_REQUEST,
      'Un parámetro no es válido. Con `INVALID_CURSOR`, vuelve a pedir la primera página.',
      [
        {
          summary: 'Parámetro no válido',
          message: 'Validation failed',
          code: 'VALIDATION_ERROR',
          details: ['limit must not be greater than 100'],
        },
        {
          summary: 'Cursor no válido o de otra lista',
          message: 'Invalid cursor',
          code: 'INVALID_CURSOR',
        },
      ],
    ),
  );
