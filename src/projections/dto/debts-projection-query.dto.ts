import { ApiPropertyOptional } from '@nestjs/swagger';
import { AMOUNT } from '../../common/validation/is-amount.decorator.js';
import { ProjectionQueryDto } from './projection-query.dto.js';
import { AreValuesById, MAX_VALUES } from './values-by-id.js';

export class DebtsProjectionQueryDto extends ProjectionQueryDto {
  @ApiPropertyOptional({
    description:
      'Cuánto pagarías al mes a una tarjeta de crédito, como `id:monto`, en dólares (USD). Repite el parámetro para cada una; las demás se pagan de contado',
    type: [String],
    maxItems: MAX_VALUES,
    example: ['019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47:50'],
  })
  @AreValuesById(AMOUNT, {
    invalid:
      'each value in cardPayments must be the id of a credit card and a positive amount of up to 10 digits and 2 decimals, such as "019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47:50"',
    repeated: 'cardPayments must have each credit card only once',
  })
  cardPayments: string[] = [];
}
