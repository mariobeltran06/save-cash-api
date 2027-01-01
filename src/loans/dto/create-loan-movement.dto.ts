import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import {
  BankAccountId,
  SavingsAccountId,
} from '../../savings/dto/paid-from-savings.dto.js';
import { LoanMovementType } from '../loan-enums.js';

export class CreateLoanMovementDto {
  @ApiProperty({
    description:
      '`addition` si se prestó más dinero, `payment` si se pagó una parte',
    enum: LoanMovementType,
    enumName: 'LoanMovementType',
    example: LoanMovementType.Payment,
  })
  @IsEnum(LoanMovementType)
  type!: LoanMovementType;

  @ApiProperty({
    description:
      'Monto en dólares (USD), como texto y mayor que cero. Un pago puede ser menor o mayor que la cuota, pero no más de lo que se debía ese día',
    example: '70.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiPropertyOptional({
    description:
      'Cuánto de `amount` va solo a capital, como texto. Baja la deuda, pero no adelanta cuotas: la próxima fecha de pago no cambia. Solo en pagos. Lo demás del pago cubre primero el interés pendiente y luego el capital',
    type: String,
    nullable: true,
    example: '20.00',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  principalAmount?: string | null;

  @ApiProperty({
    description:
      'Día del movimiento en el calendario del usuario (`YYYY-MM-DD`), igual o posterior al del préstamo',
    format: 'date',
    example: '2026-01-31',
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
