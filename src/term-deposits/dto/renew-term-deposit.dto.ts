import {
  ApiPropertyOptional,
  IntersectionType,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { IsOptional, ValidateIf } from 'class-validator';
import {
  AMOUNT,
  IsAmount,
} from '../../common/validation/is-amount.decorator.js';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import { CreateTermDepositDto } from './create-term-deposit.dto.js';

class RenewalDto {
  @ApiPropertyOptional({
    description:
      'Día de la renovación (`YYYY-MM-DD`), desde el `date` del depósito hasta hoy. Sin él se usa `dueDate`, el día en que venció',
    format: 'date',
    example: '2026-07-09',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsCalendarDate()
  date?: string;

  @ApiPropertyOptional({
    description:
      'Todo lo que valía el depósito ese día, en dólares (USD), como texto: lo depositado más los intereses, menos lo que el banco haya descontado. Sin él se usa `maturityAmount`. Es obligatorio si lo renovaste antes de `dueDate`',
    example: '1024.66',
    pattern: AMOUNT.source,
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsAmount()
  receivedAmount?: string | null;

  @ApiPropertyOptional({
    description:
      'Lo que queda en el depósito nuevo, en dólares (USD), como texto. Sin él queda todo lo recibido, con sus intereses. Envíalo si retiraste o agregaste una parte',
    example: '1000.00',
    pattern: AMOUNT.source,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsAmount()
  amount?: string;
}

/** What isn't sent stays as it was in the old deposit. */
export class RenewTermDepositDto extends IntersectionType(
  RenewalDto,
  PartialType(
    PickType(CreateTermDepositDto, [
      'interestRate',
      'interestPayment',
      'term',
      'termUnit',
      'description',
    ] as const),
    { skipNullProperties: false },
  ),
) {}
