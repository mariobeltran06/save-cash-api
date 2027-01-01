import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { SavingsMovementType } from '../savings-enums.js';

export class CreateSavingsMovementDto {
  @ApiProperty({
    description:
      '`deposit` (apartaste dinero), `withdrawal` (sacaste dinero) o `interest` (el banco te pagó intereses)',
    enum: SavingsMovementType,
    enumName: 'SavingsMovementType',
    example: SavingsMovementType.Deposit,
  })
  @IsEnum(SavingsMovementType)
  type!: SavingsMovementType;

  @ApiProperty({
    description:
      'El monto, en dólares (USD), como texto y siempre mayor que cero: `type` dice si entra o sale',
    example: '100.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Día del movimiento en el calendario del usuario (`YYYY-MM-DD`), desde el `date` de la cuenta',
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
    example: 'Ahorro de enero',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
