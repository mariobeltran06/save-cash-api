import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { PaymentMethod } from '../payment-method.js';
import { TransactionType } from '../transaction-type.js';

export class CreateTransactionDto {
  @ApiProperty({
    description: '`expense` si es un gasto, `income` si es un ingreso',
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.Expense,
  })
  @IsEnum(TransactionType)
  type!: TransactionType;

  @ApiProperty({
    description:
      'Monto como texto, para no perder centavos: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales. No lleva signo, porque `type` dice si suma o resta',
    example: '25.50',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'Día del movimiento en el calendario del usuario (`YYYY-MM-DD`). Puede ser futuro',
    format: 'date',
    example: '2026-01-15',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      'El `id` de una de tus categorías, del mismo tipo que el movimiento. `null` lo deja sin categoría',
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
      'Cómo se pagó: `cash` (efectivo, débito o transferencia) o `credit_card` (tarjeta de crédito, con su `creditCardId`). Sin él se toma `credit_card` si envías `creditCardId`, y si no, `cash`',
    enum: PaymentMethod,
    enumName: 'PaymentMethod',
    example: PaymentMethod.Cash,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({
    description:
      'El `id` de una de tus tarjetas de crédito. En un gasto, es la tarjeta con la que se pagó y sube lo que debes en ella; en un ingreso, la que recibió el reembolso. `null` si no fue con tarjeta de crédito',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsUUID()
  creditCardId?: string | null;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Supermercado',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
