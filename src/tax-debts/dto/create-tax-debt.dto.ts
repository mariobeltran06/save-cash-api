import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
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

const MAX_INSTALLMENTS = 120;

export class CreateTaxDebtDto {
  @ApiProperty({
    description:
      'Lo que debes a Hacienda, en dólares (USD) y sin los intereses que aún no te cobran. Va como texto: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales. Si ya diste una prima, envía solo lo que quedó por pagar',
    example: '900.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiPropertyOptional({
    description:
      'Si la deuda está en una amnistía fiscal. Con `true` no lleva intereses y no se envía `interestRate`; con `false`, `interestRate` es obligatorio',
    default: false,
    example: false,
  })
  // Not optional with null: a debt has an amnesty or it doesn't.
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  hasTaxAmnesty?: boolean;

  @ApiPropertyOptional({
    description:
      'La tasa de interés **anual** que te cobra Hacienda, como texto (`"7.90"` es 7.90 %). Obligatoria si no hay amnistía fiscal. Hacienda la cambia cada seis meses, así que usa la de tu resolución o mandamiento de pago. Con `"0"` no hay interés',
    type: String,
    nullable: true,
    example: '7.90',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @IsPercentage()
  interestRate?: string | null;

  @ApiPropertyOptional({
    description:
      'En cuántas cuotas mensuales la vas a pagar. Con `1`, se paga de un solo',
    type: 'integer',
    minimum: 1,
    maximum: MAX_INSTALLMENTS,
    default: 1,
    example: 9,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_INSTALLMENTS)
  installments?: number;

  @ApiPropertyOptional({
    description:
      'Cuánto es cada cuota, como texto, si Hacienda ya te la indicó. Sin él, o con `null`, se calcula una cuota fija. La última siempre se ajusta a lo que falte',
    type: String,
    nullable: true,
    example: null,
    pattern: AMOUNT.source,
  })
  @IsOptional()
  @IsAmount()
  installmentAmount?: string | null;

  @ApiProperty({
    description:
      'Día desde el que corre el interés, en el calendario del usuario (`YYYY-MM-DD`): el de la resolución, o el del vencimiento del impuesto. Ningún pago puede ser anterior',
    format: 'date',
    example: '2026-01-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiProperty({
    description:
      'Día en que vence la primera cuota, o el pago completo si es de un solo (`YYYY-MM-DD`). Igual o posterior a `date`. Las demás cuotas son cada mes, ese mismo día',
    format: 'date',
    example: '2026-02-10',
  })
  @IsCalendarDate()
  firstPaymentDate!: string;

  @ApiPropertyOptional({
    description:
      'Si sus pagos restan del balance del mes. Envía `false` si ya los registraste como gastos, para que no resten dos veces',
    default: true,
    example: true,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  affectsBalance?: boolean;

  @ApiPropertyOptional({
    description:
      'Texto libre, como el impuesto y el año. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Renta 2024',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
