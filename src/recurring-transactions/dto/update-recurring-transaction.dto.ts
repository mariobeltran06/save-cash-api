import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsBoolean, ValidateIf } from 'class-validator';
import { CreateRecurringTransactionDto } from './create-recurring-transaction.dto.js';

export class UpdateRecurringTransactionDto extends PartialType(
  OmitType(CreateRecurringTransactionDto, ['type']),
  // Leaving a field out keeps it, but only the optional ones can be null.
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({
    description:
      '`true` lo pausa y `false` lo reanuda. Las fechas que pasan en pausa no se registran, tampoco al reanudarlo',
    example: true,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isPaused?: boolean;
}
