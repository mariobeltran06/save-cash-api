import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, ValidateIf } from 'class-validator';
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
import { CardPaymentMethod, CardPaymentType } from '../card-enums.js';

export class CreateCardPaymentDto {
  @ApiProperty({
    description:
      'Qué pagaste: `minimum` (el pago mínimo), `statement` (de contado: todo el último estado de cuenta), `total` (toda la deuda, con lo comprado después del corte) u `other` (otro monto)',
    enum: CardPaymentType,
    enumName: 'CardPaymentType',
    example: CardPaymentType.Statement,
  })
  @IsEnum(CardPaymentType)
  type!: CardPaymentType;

  @ApiPropertyOptional({
    description:
      'Con qué se pagó: `cash` (efectivo, débito o transferencia) o `cashback`, que se descuenta de lo acumulado en esta misma tarjeta',
    enum: CardPaymentMethod,
    enumName: 'CardPaymentMethod',
    default: CardPaymentMethod.Cash,
    example: CardPaymentMethod.Cash,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(CardPaymentMethod)
  paymentMethod?: CardPaymentMethod;

  @ApiPropertyOptional({
    description:
      'Lo que se pagó, en dólares (USD), como texto y mayor que cero. Sin él, o con `null`, se toma lo que faltaba el día del pago según `type`. Es obligatorio con `other`. Si es más de lo que debes, queda saldo a favor',
    type: String,
    nullable: true,
    example: '150.00',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  amount?: string | null;

  @ApiProperty({
    description: 'Día del pago en el calendario del usuario (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-20',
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
    example: 'Pago de contado',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
