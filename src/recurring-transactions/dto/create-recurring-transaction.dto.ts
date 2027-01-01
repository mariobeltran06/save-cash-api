import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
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
import {
  RemittanceChannel,
  RemittanceCountry,
  RemittanceSender,
} from '../../transactions/remittance.js';
import { TransactionType } from '../../transactions/transaction-type.js';
import { RecurringFrequency } from '../recurring-enums.js';

export class CreateRecurringTransactionDto {
  @ApiProperty({
    description:
      '`expense` si es un gasto, `income` si es un ingreso. No se puede cambiar después',
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.Expense,
  })
  @IsEnum(TransactionType)
  type!: TransactionType;

  @ApiProperty({
    description:
      'Cómo se llama. Queda como `description` de cada movimiento que se registra. Se quitan los espacios alrededor y no admite saltos de línea',
    example: 'Alquiler',
    minLength: 1,
    maxLength: 100,
  })
  @IsLine(100)
  name!: string;

  @ApiProperty({
    description:
      'Monto de cada vez, en dólares (USD), como texto: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales',
    example: '350.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Cada cuánto se repite: `daily` (cada día), `weekly` (cada semana), `biweekly` (quincenal, dos veces al mes), `monthly` (cada mes) o `yearly` (cada año)',
    enum: RecurringFrequency,
    enumName: 'RecurringFrequency',
    example: RecurringFrequency.Monthly,
  })
  @IsEnum(RecurringFrequency)
  frequency!: RecurringFrequency;

  @ApiProperty({
    description:
      'Primera fecha (`YYYY-MM-DD`). De ella sale el día de las demás. Puede ser pasada, pero las fechas anteriores a hoy no se registran',
    format: 'date',
    example: '2026-01-05',
  })
  @IsCalendarDate()
  startDate!: string;

  @ApiPropertyOptional({
    description:
      'Última fecha que puede registrarse (`YYYY-MM-DD`), incluida. Sin ella, o con `null`, no termina',
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsCalendarDate()
  endDate?: string | null;

  @ApiPropertyOptional({
    description:
      'El `id` de una de tus categorías, del mismo tipo. `null` lo deja sin categoría',
    type: String,
    format: 'uuid',
    nullable: true,
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({
    description:
      'El `id` de tu tarjeta de crédito, si el gasto se cobra en ella. Solo en gastos, y no va junto con una cuenta',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsUUID()
  creditCardId?: string | null;

  @SavingsAccountId()
  savingsAccountId?: string | null;

  @BankAccountId(
    'El `id` de tu cuenta corriente o simplificada, si el gasto sale de ella o el ingreso llega a ella. El retiro o el depósito se registra solo en cada fecha. No va junto con `savingsAccountId` ni `creditCardId`',
  )
  bankAccountId?: string | null;

  @RemittanceSender()
  remittanceSender?: string | null;

  @RemittanceCountry()
  remittanceCountry?: string | null;

  @RemittanceChannel()
  remittanceChannel?: string | null;
}
