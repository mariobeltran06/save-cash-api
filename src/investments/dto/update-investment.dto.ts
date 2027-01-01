import { PartialType } from '@nestjs/swagger';
import { CreateInvestmentDto } from './create-investment.dto.js';

export class UpdateInvestmentDto extends PartialType(CreateInvestmentDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
