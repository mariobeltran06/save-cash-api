import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, ValidateIf } from 'class-validator';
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

export class CreatePawnDto {
  @ApiProperty({
    description: 'El artículo empeñado. Se quitan los espacios alrededor',
    example: 'Laptop Dell',
    minLength: 1,
    maxLength: 100,
  })
  @IsLine(100)
  item!: string;

  @ApiPropertyOptional({
    description: 'La casa de empeño, como texto libre. `null` la deja vacía',
    type: String,
    nullable: true,
    example: 'Casa de empeño del centro',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsLine(100)
  pawnShop?: string | null;

  @ApiProperty({
    description:
      'Lo que te prestaron por el artículo, en dólares (USD) y sin intereses. Va como texto: mayor que cero, con punto decimal, hasta 10 enteros y 2 decimales',
    example: '200.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiPropertyOptional({
    description:
      'Porcentaje de interés mensual, como texto (`"10"` es 10 % cada mes). Sin él, o con `null`, no hay interés',
    type: String,
    nullable: true,
    example: '10',
    pattern: PERCENTAGE.source,
  })
  @IsOptional()
  @IsPercentage()
  interestRate?: string | null;

  @ApiProperty({
    description:
      'Día en que lo empeñaste y recibiste el dinero, en el calendario del usuario (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiProperty({
    description:
      'Último día para recuperarlo (`YYYY-MM-DD`), igual o posterior a `date`. Si pasa y sigue empeñado, se da por perdido. Si te dan una prórroga, cámbialo con `PATCH`',
    format: 'date',
    example: '2026-04-10',
  })
  @IsCalendarDate()
  dueDate!: string;

  @ApiPropertyOptional({
    description:
      'Si el empeño cuenta en el balance del mes. Envía `false` si es de hace tiempo y ese dinero ya no lo tienes: no contará ni como ingreso si pierdes el artículo',
    default: true,
    example: true,
  })
  // Not optional with null: it's true or false.
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  affectsBalance?: boolean;

  @ApiPropertyOptional({
    description:
      'Texto libre. Se quitan los espacios alrededor y no admite saltos de línea. `null` lo deja vacío',
    type: String,
    nullable: true,
    example: 'Boleta 1542',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}
