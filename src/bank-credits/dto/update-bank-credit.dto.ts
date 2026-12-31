import { PartialType } from '@nestjs/swagger';
import { CreateBankCreditDto } from './create-bank-credit.dto.js';

export class UpdateBankCreditDto extends PartialType(CreateBankCreditDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
