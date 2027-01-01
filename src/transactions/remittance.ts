import { applyDecorators, BadRequestException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO31661Alpha2, IsOptional } from 'class-validator';
import { IsLine } from '../common/validation/is-line.decorator.js';

/** Where the money of an income came from, when somebody sent it. */
export interface Remittance {
  remittanceSender: string | null;
  /** ISO 3166-1 alpha-2, in capitals. The name depends on the language. */
  remittanceCountry: string | null;
  /** Free text: a company, a bank, an app or a person who brought it. */
  remittanceChannel: string | null;
}

/** For the check of a table, because an expense has none of it. */
export const REMITTANCE_ONLY_IN_INCOME = `"type" = 'income' OR num_nonnulls("remittance_sender", "remittance_country", "remittance_channel") = 0`;

export const remittanceInExpense = (): BadRequestException =>
  new BadRequestException('Only an income can have remittance data', {
    errorCode: 'INVALID_REMITTANCE',
  });

export const INVALID_REMITTANCE = {
  summary: 'Un gasto con datos de remesa',
  message: 'Only an income can have remittance data',
  code: 'INVALID_REMITTANCE',
};

const OPTIONAL_TEXT = {
  type: String,
  nullable: true,
  example: null,
} as const;

/** In the body of an income. */
export const RemittanceSender = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({
      ...OPTIONAL_TEXT,
      description:
        'Quién envió la remesa. Solo en ingresos. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
      minLength: 1,
      maxLength: 100,
    }),
    IsOptional(),
    IsLine(100),
  );

export const RemittanceCountry = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({
      ...OPTIONAL_TEXT,
      description:
        'Desde qué país se envió la remesa, con su código ISO 3166-1 de 2 letras, como `US` (Estados Unidos) o `ES` (España). Solo en ingresos. `null` lo deja vacío',
      minLength: 2,
      maxLength: 2,
    }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toUpperCase() : value,
    ),
    IsOptional(),
    IsISO31661Alpha2(),
  );

export const RemittanceChannel = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({
      ...OPTIONAL_TEXT,
      description:
        'Por qué medio llegó la remesa, como `Western Union`, un banco o una app. Es texto libre. Solo en ingresos. `null` lo deja vacío',
      minLength: 1,
      maxLength: 100,
    }),
    IsOptional(),
    IsLine(100),
  );

/** The same, in the response. */
export const RemittanceSenderResponse = (): PropertyDecorator =>
  ApiProperty({
    ...OPTIONAL_TEXT,
    description: 'Quién envió la remesa; `null` si no se indicó',
  });

export const RemittanceCountryResponse = (): PropertyDecorator =>
  ApiProperty({
    ...OPTIONAL_TEXT,
    description:
      'Desde qué país se envió la remesa, con su código ISO 3166-1 de 2 letras en mayúsculas; `null` si no se indicó',
  });

export const RemittanceChannelResponse = (): PropertyDecorator =>
  ApiProperty({
    ...OPTIONAL_TEXT,
    description: 'Por qué medio llegó la remesa; `null` si no se indicó',
  });
