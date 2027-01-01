import { PartialType } from '@nestjs/swagger';
import { CreateTaxDebtDto } from './create-tax-debt.dto.js';

export class UpdateTaxDebtDto extends PartialType(CreateTaxDebtDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
