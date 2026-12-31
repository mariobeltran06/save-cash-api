import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { LoanMovementType } from '../loan-enums.js';

export class CreateLoanMovementDto {
  @ApiProperty({
    description:
      '`addition` si te prestaron más dinero, `payment` si pagaste una parte',
    enum: LoanMovementType,
    enumName: 'LoanMovementType',
    example: LoanMovementType.Payment,
  })
  @IsEnum(LoanMovementType)
  type!: LoanMovementType;

  @ApiProperty({
    description:
      'Monto en dólares (USD), como texto y mayor que cero. Un pago puede ser menor o mayor que la cuota, pero no más de lo que debías ese día',
    example: '50.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Día del movimiento en el calendario del usuario (`YYYY-MM-DD`), igual o posterior al del préstamo',
    format: 'date',
    example: '2026-01-31',
  })
  @IsCalendarDate()
  date!: string;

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
