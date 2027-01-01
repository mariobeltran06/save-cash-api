import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import {
  AMOUNT,
  AMOUNT_OR_ZERO,
  IsAmount,
  IsAmountOrZero,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';

import {
  IsPercentage,
  PERCENTAGE,
} from '../../common/validation/is-percentage.decorator.js';
import { InterestPeriod } from '../../loans/loan-enums.js';

const LAST_FOUR = /^\d{4}$/;

export class CreateSavingsAccountDto {
  @ApiProperty({
    description:
      'El `id` del banco donde tienes la cuenta, de `GET /api/v1/banks`',
    example: 'banco-agricola',
  })
  @IsString()
  bankId!: string;

  @ApiProperty({
    description:
      'Un nombre para reconocerla. Se quitan los espacios alrededor. No escribas aquí el número completo',
    example: 'Ahorro para emergencias',
    minLength: 1,
    maxLength: 50,
  })
  @IsLine(50)
  name!: string;

  @ApiPropertyOptional({
    description:
      'Solo los últimos 4 dígitos de la cuenta, como texto. El número completo no se guarda nunca',
    type: String,
    nullable: true,
    example: '4321',
    pattern: LAST_FOUR.source,
  })
  @IsOptional()
  @Matches(LAST_FOUR, {
    message: '$property must be a string with 4 digits, such as "4321"',
  })
  lastFourDigits?: string | null;

  @ApiPropertyOptional({
    description:
      'Lo que ya tenías en la cuenta al llegar a `date`, en dólares (USD), como texto. No cambia el balance del mes',
    default: '0',
    example: '500.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  // Not optional with null: no balance is "0".
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  initialBalance?: string;

  @ApiPropertyOptional({
    description:
      'La tasa de interés que gana la cuenta, como texto (`"3"` es 3 %). Es mensual o anual según `interestPeriod`. Con ella se estima lo que gana al mes. `null` si no gana o no la sabes',
    type: String,
    nullable: true,
    example: '3.00',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @IsPercentage()
  interestRate?: string | null;

  @ApiPropertyOptional({
    description:
      'Si `interestRate` es `monthly` (mensual) o `yearly` (anual). Es obligatorio si hay tasa',
    enum: InterestPeriod,
    enumName: 'InterestPeriod',
    nullable: true,
    example: InterestPeriod.Yearly,
  })
  @IsOptional()
  @IsEnum(InterestPeriod)
  interestPeriod?: InterestPeriod | null;

  @ApiPropertyOptional({
    description:
      'Tu meta: cuánto quieres llegar a tener en la cuenta, en dólares (USD), como texto. `null` la quita',
    type: String,
    nullable: true,
    example: '1000.00',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  goalAmount?: string | null;

  @ApiProperty({
    description:
      'Desde qué día llevas la cuenta aquí, en el calendario del usuario (`YYYY-MM-DD`). Ningún movimiento puede ser anterior',
    format: 'date',
    example: '2026-01-05',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Para tres meses de gastos',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
