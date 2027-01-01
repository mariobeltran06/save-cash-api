import { PartialType } from '@nestjs/swagger';
import { CreatePawnDto } from './create-pawn.dto.js';

export class UpdatePawnDto extends PartialType(CreatePawnDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {}
