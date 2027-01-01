import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, ValidateIf } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import {
  BankAccountId,
  SavingsAccountId,
} from '../../savings/dto/paid-from-savings.dto.js';
import { IsLine } from '../../common/validation/is-line.decorator.js';

export class RedeemPawnDto {
  @ApiProperty({
    description:
      'Día en que recuperaste el artículo (`YYYY-MM-DD`), igual o posterior al último pago',
    format: 'date',
    example: '2026-03-10',
  })
  @IsCalendarDate()
  date!: string;

  @ApiPropertyOptional({
    description:
      'Lo que pagaste ese día para recuperarlo, en dólares (USD), como texto. Sin él, se calcula lo que faltaba. Envíalo si la casa de empeño cobró otra cantidad',
    example: '220.00',
    pattern: AMOUNT.source,
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsAmount()
  amount?: string | null;

  @SavingsAccountId()
  savingsAccountId?: string | null;

  @BankAccountId()
  bankAccountId?: string | null;

  @ApiPropertyOptional({
    description:
      'Texto libre para ese pago. Se quitan los espacios alrededor y no admite saltos de línea',
    type: String,
    nullable: true,
    example: 'Pago final',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsLine(200)
  description?: string | null;
}

export class ForfeitPawnDto {
  @ApiProperty({
    description:
      'Día en que decidiste no recuperarlo (`YYYY-MM-DD`), entre el último pago y `dueDate`. El ingreso extra cuenta en ese mes',
    format: 'date',
    example: '2026-04-10',
  })
  @IsCalendarDate()
  date!: string;
}

export class ReopenPawnDto {
  @ApiPropertyOptional({
    description:
      'El nuevo último día para recuperarlo (`YYYY-MM-DD`), hoy o después. Es obligatorio si el que tenía ya pasó; sin él, se conserva',
    format: 'date',
    example: '2026-05-10',
  })
  // Not optional with null: a pawn always has one.
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsCalendarDate()
  dueDate?: string;
}
