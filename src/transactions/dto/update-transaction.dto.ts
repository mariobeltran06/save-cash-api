import { PartialType } from '@nestjs/swagger';
import { CreateTransactionDto } from './create-transaction.dto.js';

export class UpdateTransactionDto extends PartialType(CreateTransactionDto, {
  // Leaving a field out keeps it, but null isn't a type, an amount or a date.
  skipNullProperties: false,
}) {}
