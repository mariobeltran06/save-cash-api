import { ApiPropertyOptional } from '@nestjs/swagger';
import { AMOUNT } from '../../common/validation/is-amount.decorator.js';
import { DebtsProjectionQueryDto } from './debts-projection-query.dto.js';
import { AreValuesById, MAX_VALUES } from './values-by-id.js';

const AMOUNT_RULE =
  'and a positive amount of up to 10 digits and 2 decimals, such as "019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47:50"';

/** The changes to try. `cardPayments` isn't one: it says how things are now. */
export class WhatIfQueryDto extends DebtsProjectionQueryDto {
  @ApiPropertyOptional({
    description:
      'Cuánto más ahorrarías al mes en una cuenta de ahorro, como `id:monto`, en dólares (USD). Repite el parámetro para cada una',
    type: [String],
    maxItems: MAX_VALUES,
    example: ['019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47:50'],
  })
  @AreValuesById(AMOUNT, {
    invalid: `each value in extraSavings must be the id of a savings account ${AMOUNT_RULE}`,
    repeated: 'extraSavings must have each savings account only once',
  })
  extraSavings: string[] = [];

  @ApiPropertyOptional({
    description:
      'Cuánto más pagarías cada mes a una deuda, además de su cuota, como `id:monto`, en dólares (USD). Repite el parámetro para cada una',
    type: [String],
    maxItems: MAX_VALUES,
    example: ['019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52:100'],
  })
  @AreValuesById(AMOUNT, {
    invalid: `each value in extraPayments must be the id of a debt ${AMOUNT_RULE}`,
    repeated: 'extraPayments must have each debt only once',
  })
  extraPayments: string[] = [];

  @ApiPropertyOptional({
    description:
      'Cuánto más pagarías a una deuda una sola vez, con su próxima cuota, como `id:monto`, en dólares (USD). Repite el parámetro para cada una. Se puede combinar con `extraPayments`',
    type: [String],
    maxItems: MAX_VALUES,
    example: ['019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52:500'],
  })
  @AreValuesById(AMOUNT, {
    invalid: `each value in oneTimePayments must be the id of a debt ${AMOUNT_RULE}`,
    repeated: 'oneTimePayments must have each debt only once',
  })
  oneTimePayments: string[] = [];
}
