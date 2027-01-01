import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import {
  AMOUNT,
  AMOUNT_OR_ZERO,
  IsAmount,
  IsAmountOrZero,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import {
  BankAccountId,
  SavingsAccountId,
} from '../../savings/dto/paid-from-savings.dto.js';

export class CreateContributionDto {
  @ApiProperty({
    description:
      'El dinero que agregaste a la inversión, en dólares (USD), como texto',
    example: '500.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Día en que lo agregaste (`YYYY-MM-DD`), desde el `date` de la inversión hasta hoy',
    format: 'date',
    example: '2026-03-10',
  })
  @IsCalendarDate()
  date!: string;

  @SavingsAccountId()
  savingsAccountId?: string | null;

  @BankAccountId()
  bankAccountId?: string | null;

  @ApiPropertyOptional({
    description: 'Texto libre de una línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Aguinaldo',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}

export class CreateWithdrawalDto {
  @ApiProperty({
    description:
      'Todo lo que tenías en la inversión justo antes de retirar, con sus ganancias o pérdidas, en dólares (USD), como texto. Con esto se calcula la ganancia. `"0"` si lo perdiste todo',
    example: '1800.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @IsAmountOrZero()
  totalValue!: string;

  @ApiPropertyOptional({
    description:
      'Lo que retiraste, en dólares (USD), como texto. No puede pasar de `totalValue`. Sin él, o con `null`, retiraste todo y la inversión se cierra',
    type: String,
    nullable: true,
    example: '600.00',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  amount?: string | null;

  @ApiProperty({
    description:
      'Día en que lo retiraste (`YYYY-MM-DD`), desde el `date` de la inversión hasta hoy',
    format: 'date',
    example: '2026-06-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      'El `id` de tu cuenta de ahorro, si el dinero llegó a ella. Se registra solo un depósito de lo retirado en la cuenta, así que no registres otro. Sin él, o con `null`, queda como dinero disponible. No va junto con `bankAccountId`',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsUUID()
  savingsAccountId?: string | null;

  @BankAccountId(
    'El `id` de tu cuenta corriente o simplificada, si el dinero llegó a ella. Se registra solo un depósito de lo retirado en la cuenta, así que no registres otro. No va junto con `savingsAccountId`',
  )
  bankAccountId?: string | null;

  @ApiPropertyOptional({
    description: 'Texto libre de una línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Para el viaje',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
