import { applyDecorators, BadRequestException } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/** The shape of a code. Whether it exists, the foreign key says. */
export const IsCountryCode = (): PropertyDecorator =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toUpperCase() : value,
    ),
    Matches(/^[A-Z]{2}$/, {
      message: '$property must be a country code of 2 letters, such as "US"',
    }),
  );

export const COUNTRY_NOT_FOUND = {
  summary: 'El país no está en el catálogo',
  message: 'Country not found',
  code: 'COUNTRY_NOT_FOUND',
};

export const countryNotFound = (): BadRequestException =>
  new BadRequestException(COUNTRY_NOT_FOUND.message, {
    errorCode: COUNTRY_NOT_FOUND.code,
  });
