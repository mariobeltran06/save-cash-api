import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { ValidateIf } from 'class-validator';
import {
  AMOUNT_OR_ZERO,
  IsAmountOrZero,
} from '../../common/validation/is-amount.decorator.js';
import { CreateCreditPaymentDto } from './create-credit-payment.dto.js';

/** A payment without an amount: it's all that is owed that day. */
export class CreditPayoffDto extends PickType(CreateCreditPaymentDto, [
  'date',
  'description',
  'savingsAccountId',
  'bankAccountId',
]) {
  @ApiPropertyOptional({
    description:
      'El seguro que se pagó ese día además de la deuda, como texto. Aquí no se toma el del crédito',
    default: '0',
    example: '3.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  insuranceAmount?: string;
}
