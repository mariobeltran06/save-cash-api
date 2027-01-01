import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';

export class WithdrawTermDepositDto {
  @ApiProperty({
    description:
      'Día en que el banco te devolvió el dinero (`YYYY-MM-DD`), desde el `date` del depósito hasta hoy',
    format: 'date',
    example: '2026-07-09',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      'Todo lo que te entregó el banco ese día, en dólares (USD), como texto: lo depositado más los intereses, menos lo que haya descontado. Sin él se usa `maturityAmount`. Es obligatorio si lo retiraste antes de `dueDate`',
    example: '1024.66',
    pattern: AMOUNT.source,
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsAmount()
  amount?: string | null;
}
