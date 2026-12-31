import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsUUID, ValidateIf } from 'class-validator';
import { CreateBankCreditDto } from '../../bank-credits/dto/create-bank-credit.dto.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';

export class CreateExtraFinancingDto extends OmitType(CreateBankCreditDto, [
  'bankId',
  'firstPaymentDate',
]) {
  @ApiProperty({
    description:
      'El `id` de la tarjeta que lo dio, de `GET /api/v1/credit-cards`. Su banco es el del extrafinanciamiento',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  @IsUUID()
  creditCardId!: string;

  @ApiPropertyOptional({
    description:
      'Día de la primera cuota (`YYYY-MM-DD`), igual o posterior a `date`. Las siguientes son cada mes, ese mismo día. Sin él se toma la fecha de pago de la tarjeta para el corte que sigue a `date`',
    format: 'date',
    example: '2026-02-25',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsCalendarDate()
  firstPaymentDate?: string;
}
