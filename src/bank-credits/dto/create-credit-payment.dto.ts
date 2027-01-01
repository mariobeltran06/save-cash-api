import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, ValidateIf } from 'class-validator';
import {
  AMOUNT,
  AMOUNT_OR_ZERO,
  IsAmount,
  IsAmountOrZero,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import {
  BankAccountId,
  SavingsAccountId,
} from '../../savings/dto/paid-from-savings.dto.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';

export class CreateCreditPaymentDto {
  @ApiProperty({
    description:
      'Todo lo que se pagó, en dólares (USD), como texto y mayor que cero. Puede ser menor o mayor que la cuota',
    example: '219.05',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiPropertyOptional({
    description:
      'El pago extra: cuánto de `amount` va solo a capital, como texto. La próxima fecha de pago no cambia; se acorta el plazo o baja la cuota, según `extraPaymentEffect`. Solo se acepta el día de la cuota o en `principalPaymentDays`',
    default: '0',
    example: '50.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  principalAmount?: string;

  @ApiPropertyOptional({
    description:
      'Cuánto de `amount` fue seguro, como texto. Sin él se toma el `insuranceAmount` del crédito, hasta donde alcance el pago. Envía `"0"` si este pago no lo incluye, como la segunda parte de una cuota',
    example: '3.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  insuranceAmount?: string;

  @ApiPropertyOptional({
    description:
      'Cuánto de `amount` fue interés moratorio según tu recibo, como texto. Sin él, o con `null`, se toma el calculado. Envía `"0"` si el banco no te lo cobró',
    type: String,
    nullable: true,
    example: '0.62',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @IsOptional()
  @IsAmountOrZero()
  lateInterestAmount?: string | null;

  @ApiProperty({
    description:
      'Día del pago en el calendario del usuario (`YYYY-MM-DD`), igual o posterior al del crédito',
    format: 'date',
    example: '2026-02-10',
  })
  @IsCalendarDate()
  date!: string;

  @SavingsAccountId()
  savingsAccountId?: string | null;

  @BankAccountId()
  bankAccountId?: string | null;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea',
    type: String,
    nullable: true,
    example: 'Primera cuota',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
