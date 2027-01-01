import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEnum, ValidateIf } from 'class-validator';
import { SavingsAccountStatus } from '../savings-enums.js';
import { CreateSavingsAccountDto } from './create-savings-account.dto.js';

export class UpdateSavingsAccountDto extends PartialType(
  CreateSavingsAccountDto,
  {
    // Leaving a field out keeps it, but only the optional ones can be null.
    skipNullProperties: false,
  },
) {
  @ApiPropertyOptional({
    description:
      '`closed` si ya no usas la cuenta, que debe estar en cero; `active` para volver a usarla',
    enum: SavingsAccountStatus,
    enumName: 'SavingsAccountStatus',
    example: SavingsAccountStatus.Active,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(SavingsAccountStatus)
  status?: SavingsAccountStatus;
}
