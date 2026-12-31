import { PartialType } from '@nestjs/swagger';
import { CreateCreditCardDto } from './create-credit-card.dto.js';

export class UpdateCreditCardDto extends PartialType(CreateCreditCardDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
