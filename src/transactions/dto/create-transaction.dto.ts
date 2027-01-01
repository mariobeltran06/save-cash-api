import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import { isPoints, PaymentMethod } from '../payment-method.js';
import {
  BankAccountId,
  SavingsAccountId,
} from '../../savings/dto/paid-from-savings.dto.js';
import {
  RemittanceChannel,
  RemittanceCountry,
  RemittanceSender,
} from '../remittance.js';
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

  @ApiPropertyOptional({
    description:
      'Monto como texto, para no perder centavos: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales. No lleva signo, porque `type` dice si suma o resta. Es en dólares (USD). Es obligatorio, salvo si `paymentMethod` es `points` o `miles`: ahí es cuánto valía, si lo sabes, y no cuenta en el balance',
    type: String,
    nullable: true,
    example: '25.50',
    pattern: AMOUNT.source,
  })
  @ValidateIf(
    ({ paymentMethod }: CreateTransactionDto, value: unknown) =>
      !isPoints(paymentMethod) || (value !== undefined && value !== null),
  )
  @IsAmount()
  amount?: string | null;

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
      'Cómo se pagó el gasto, o qué se recibió en el ingreso: `cash` (efectivo, débito o transferencia), `credit_card` (tarjeta de crédito), `cashback`, `points` (puntos) o `miles` (millas). Todos menos `cash` necesitan `creditCardId`. Sin él se toma `credit_card` si envías `creditCardId`, y si no, `cash`',
    enum: PaymentMethod,
    enumName: 'PaymentMethod',
    example: PaymentMethod.Cash,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({
    description:
      'Cuántos puntos o millas se gastaron o se recibieron, como texto. Es obligatorio si `paymentMethod` es `points` o `miles`, y no se envía con los demás',
    type: String,
    nullable: true,
    example: null,
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  points?: string | null;

  @ApiPropertyOptional({
    description:
      'El `id` de una de tus tarjetas de crédito. En un gasto, es la tarjeta con la que se pagó y sube lo que debes en ella; en un ingreso, la que recibió el reembolso. Con `cashback`, `points` o `miles`, es la tarjeta que los acumula. `null` con `cash`',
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
    'El `id` de tu cuenta corriente o simplificada, si el gasto salió de ella o el ingreso llegó a ella. Se registra solo un retiro o un depósito de ese monto en la cuenta, así que no registres otro. Solo con `paymentMethod: cash`, y no va junto con `savingsAccountId`',
  )
  bankAccountId?: string | null;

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

  @RemittanceSender()
  remittanceSender?: string | null;

  @RemittanceCountry()
  remittanceCountry?: string | null;

  @RemittanceChannel()
  remittanceChannel?: string | null;
}
