import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';

export class CreateSavingsGoalDto {
  @ApiProperty({
    description: 'Para qué ahorras. Se quitan los espacios alrededor',
    example: 'Viaje a Guatemala',
    minLength: 1,
    maxLength: 50,
  })
  @IsLine(50)
  name!: string;

  @ApiProperty({
    description:
      'Cuánto quieres juntar para esta meta, en dólares (USD), como texto y mayor que cero',
    example: '600.00',
    pattern: AMOUNT.source,
  })
  @IsAmount()
  amount!: string;

  @ApiPropertyOptional({
    description:
      'Para qué día la quieres cumplir, en el calendario del usuario (`YYYY-MM-DD`), desde hoy. Con ella se calcula cuánto ahorrar al mes, y las metas más próximas se llenan primero. `null` si no tiene fecha',
    type: String,
    format: 'date',
    nullable: true,
    example: '2030-12-15',
  })
  @IsOptional()
  @IsCalendarDate()
  targetDate?: string | null;
}
