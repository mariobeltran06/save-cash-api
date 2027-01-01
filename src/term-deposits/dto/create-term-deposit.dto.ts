import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';
import {
  IsPercentage,
  PERCENTAGE,
} from '../../common/validation/is-percentage.decorator.js';
import { DepositTermUnit, InterestPayment } from '../deposit-enums.js';
import { MAX_TERM } from '../deposit-terms.js';
import { BankAccountId } from '../../savings/dto/paid-from-savings.dto.js';

export class CreateTermDepositDto {
  @ApiProperty({
    description:
      'El `id` del banco donde está el depósito, de `GET /api/v1/banks`',
    example: 'banco-agricola',
  })
  @IsString()
  bankId!: string;

  @ApiProperty({
    description: 'Lo que depositaste, en dólares (USD), como texto',
    example: '1000.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'La tasa de interés anual del depósito, como texto (`"5"` es 5 %)',
    example: '5.00',
    pattern: PERCENTAGE.source,
  })
  @IsPercentage()
  interestRate!: string;

  @ApiPropertyOptional({
    description:
      'Cuándo te paga el banco los intereses: todos al vencimiento (`at_maturity`) o cada mes (`monthly`)',
    enum: InterestPayment,
    enumName: 'InterestPayment',
    default: InterestPayment.AtMaturity,
    example: InterestPayment.AtMaturity,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(InterestPayment)
  interestPayment?: InterestPayment;

  @ApiProperty({
    description:
      'El plazo, en días, meses o años según `termUnit`. Máximo 3650 días, 120 meses o 10 años',
    type: 'integer',
    minimum: 1,
    maximum: MAX_TERM.days,
    example: 180,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_TERM.days)
  term!: number;

  @ApiPropertyOptional({
    description:
      'Si `term` son días (`days`), meses (`months`) o años (`years`)',
    enum: DepositTermUnit,
    enumName: 'DepositTermUnit',
    default: DepositTermUnit.Days,
    example: DepositTermUnit.Days,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(DepositTermUnit)
  termUnit?: DepositTermUnit;

  @ApiProperty({
    description:
      'Día en que abriste el depósito, en el calendario del usuario (`YYYY-MM-DD`). Con el plazo se calcula `dueDate`',
    format: 'date',
    example: '2026-01-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      '`true` si ya tenías el depósito antes de llevar tus cuentas aquí: abrirlo no resta del balance del mes. Al retirarlo sí suma',
    default: false,
    example: false,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isPreexisting?: boolean;

  @ApiPropertyOptional({
    description:
      'El `id` de tu cuenta de ahorro, si el dinero salió de ella. Se registra solo un retiro de ese monto en la cuenta, así que no registres otro. Sin él, o con `null`, sale de tu dinero disponible. No va con `isPreexisting: true`',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsUUID()
  savingsAccountId?: string | null;

  @BankAccountId(
    'El `id` de tu cuenta corriente o simplificada, si el dinero salió de ella. Se registra solo un retiro de ese monto en la cuenta, así que no registres otro. No va junto con `savingsAccountId` ni con `isPreexisting: true`',
  )
  bankAccountId?: string | null;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Para la prima de la casa',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
