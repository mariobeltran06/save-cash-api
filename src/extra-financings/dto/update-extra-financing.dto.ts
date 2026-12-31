import { PartialType } from '@nestjs/swagger';
import { CreateExtraFinancingDto } from './create-extra-financing.dto.js';

export class UpdateExtraFinancingDto extends PartialType(
  CreateExtraFinancingDto,
  // Leaving a field out keeps it, but only the optional ones can be null.
  { skipNullProperties: false },
) {}
