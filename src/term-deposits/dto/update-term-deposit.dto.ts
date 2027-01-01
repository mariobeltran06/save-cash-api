import { PartialType } from '@nestjs/swagger';
import { CreateTermDepositDto } from './create-term-deposit.dto.js';

export class UpdateTermDepositDto extends PartialType(CreateTermDepositDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
