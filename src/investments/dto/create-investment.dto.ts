import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, ValidateIf } from 'class-validator';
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

export class CreateInvestmentDto {
  @ApiProperty({
    description: 'Cómo se llama la inversión',
    example: 'Fondo de inversión',
    minLength: 1,
    maxLength: 100,
  })
  @IsLine(100)
  name!: string;

  @ApiProperty({
    description:
      'Lo que invertiste al empezar, en dólares (USD), como texto. Lo que agregues después va en `POST /api/v1/investments/{id}/contributions`',
    example: '1000.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description: 'Día en que empezaste la inversión (`YYYY-MM-DD`), hasta hoy',
    format: 'date',
    example: '2026-01-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      '`true` si ya tenías la inversión antes de llevar tus cuentas aquí: `amount` no resta del balance del mes. Lo que agregues después sí resta, y lo que retires suma',
    default: false,
    example: false,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isPreexisting?: boolean;

  @SavingsAccountId()
  savingsAccountId?: string | null;

  @BankAccountId()
  bankAccountId?: string | null;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Para el retiro, a largo plazo',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
