import { PartialType } from '@nestjs/swagger';
import { CreateLoanDto } from './create-loan.dto.js';

export class UpdateLoanDto extends PartialType(CreateLoanDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
