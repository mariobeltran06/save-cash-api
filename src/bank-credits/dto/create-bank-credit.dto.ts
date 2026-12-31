import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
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
import { ExtraPaymentEffect, TermUnit } from '../credit-enums.js';

const MAX_TERM = 480;

export class CreateBankCreditDto {
  @ApiProperty({
    description: 'El `id` del banco, de `GET /api/v1/banks`',
    example: 'banco-agricola',
  })
  @IsString()
  bankId!: string;

  @ApiProperty({
    description:
      'El monto de la deuda, en dólares (USD) y sin intereses. Va como texto: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales',
    example: '5000.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiProperty({
    description:
      'La tasa de interés nominal **anual** del contrato, como texto (`"12"` es 12 %). No es la tasa efectiva, que ya incluye comisiones y seguros',
    example: '12.00',
    pattern: PERCENTAGE.source,
  })
  @IsPercentage()
  interestRate!: string;

  @ApiPropertyOptional({
    description:
      'La tasa de interés moratorio **anual**, como texto. Si te pasas de la fecha de pago, se cobra por cada día de atraso sobre el capital de las cuotas vencidas, además del interés normal. Con `"0"` no hay',
    default: '0',
    example: '5.00',
    pattern: PERCENTAGE.source,
  })
  // Not optional with null: "0" means that there's none.
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsPercentage()
  lateInterestRate?: string;

  @ApiProperty({
    description:
      'En cuántos meses o años se va a pagar, según `termUnit`. Máximo 480 meses o 40 años',
    type: 'integer',
    minimum: 1,
    maximum: MAX_TERM,
    example: 36,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_TERM)
  term!: number;

  @ApiPropertyOptional({
    description: 'Si `term` son meses (`months`) o años (`years`)',
    enum: TermUnit,
    enumName: 'TermUnit',
    default: TermUnit.Months,
    example: TermUnit.Months,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(TermUnit)
  termUnit?: TermUnit;

  @ApiPropertyOptional({
    description:
      'La cuota mensual completa que cobra el banco, con el seguro incluido, como texto. Sin ella, o con `null`, se calcula una cuota fija con `amount`, `interestRate` y `term`, y se le suma `insuranceAmount`',
    type: String,
    nullable: true,
    example: '169.05',
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  installmentAmount?: string | null;

  @ApiPropertyOptional({
    description:
      'Cuánto de cada cuota es seguro u otro cobro mensual fijo, como texto. No baja la deuda. Debe ser menor que la cuota',
    default: '0',
    example: '3.00',
    pattern: AMOUNT_OR_ZERO.source,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmountOrZero()
  insuranceAmount?: string;

  @ApiProperty({
    description:
      'Día en que el banco entregó el dinero, en el calendario del usuario (`YYYY-MM-DD`). Desde ahí corre el interés',
    format: 'date',
    example: '2026-01-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiProperty({
    description:
      'Día de la primera cuota (`YYYY-MM-DD`), igual o posterior a `date`. Las siguientes son cada mes, ese mismo día',
    format: 'date',
    example: '2026-02-10',
  })
  @IsCalendarDate()
  firstPaymentDate!: string;

  @ApiPropertyOptional({
    description:
      'Los días del mes en que tu banco acepta pagos solo a capital, además del día de la cuota. En un mes sin ese día vale el último. Con `[]`, solo el día de la cuota',
    type: 'array',
    items: { type: 'integer', minimum: 1, maximum: 31 },
    default: [],
    example: [15, 30],
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(31, { each: true })
  principalPaymentDays?: number[];

  @ApiPropertyOptional({
    description:
      'Qué hace tu banco con un pago extra a capital: `shorter_term` mantiene la cuota y el crédito termina antes; `lower_installment` mantiene la última fecha y baja la cuota',
    enum: ExtraPaymentEffect,
    enumName: 'ExtraPaymentEffect',
    default: ExtraPaymentEffect.ShorterTerm,
    example: ExtraPaymentEffect.ShorterTerm,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(ExtraPaymentEffect)
  extraPaymentEffect?: ExtraPaymentEffect;

  @ApiPropertyOptional({
    description:
      'Si el crédito cuenta en el balance del mes mientras no esté cancelado. Envía `false` si es de hace tiempo y ese dinero ya no lo tienes',
    default: true,
    example: true,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  affectsBalance?: boolean;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Remodelación de la casa',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
