import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import {
  BankAccountId,
  SavingsAccountId,
} from '../../savings/dto/paid-from-savings.dto.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';

export class CreatePawnPaymentDto {
  @ApiProperty({
    description:
      'Lo que pagaste, en dólares (USD), como texto. Debe ser menos que todo lo que se debía ese día',
    example: '20.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Día del pago en el calendario del usuario (`YYYY-MM-DD`), desde el del empeño hasta `dueDate`, o hasta `closedOn` si ya se dio por perdido',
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
    example: 'Interés de enero',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
