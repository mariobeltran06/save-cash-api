import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { BankAccountId } from '../../savings/dto/paid-from-savings.dto.js';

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

  @ApiPropertyOptional({
    description:
      'El `id` de tu cuenta de ahorro, si el dinero llegó a ella. Se registra solo un depósito de todo lo recibido en la cuenta, así que no registres otro. Sin él, o con `null`, queda como dinero disponible',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsUUID()
  savingsAccountId?: string | null;

  @BankAccountId(
    'El `id` de tu cuenta corriente o simplificada, si el dinero llegó a ella. Se registra solo un depósito de todo lo recibido en la cuenta, así que no registres otro. No va junto con `savingsAccountId`',
  )
  bankAccountId?: string | null;
}
