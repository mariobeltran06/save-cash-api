import { PickType } from '@nestjs/swagger';
import { CreateLoanMovementDto } from './create-loan-movement.dto.js';

/** A payment without an amount: it's all that is owed that day. */
export class LoanPayoffDto extends PickType(CreateLoanMovementDto, [
  'date',
  'description',
  'savingsAccountId',
  'bankAccountId',
]) {}
