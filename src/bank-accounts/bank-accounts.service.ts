import { Injectable } from '@nestjs/common';
import { AccountsService } from '../savings/accounts.service.js';
import { SavingsAttachmentsService } from '../savings/savings-attachments.service.js';
import { bankAccountNotFound } from '../savings/savings-errors.js';

/**
 * Checking and simplified accounts. They work as the savings, in the same
 * tables, but their money is available: the balance of the month has it.
 */
@Injectable()
export class BankAccountsService extends AccountsService {
  protected readonly isBank = true;
  protected readonly notFound = bankAccountNotFound;
}

@Injectable()
export class BankAccountAttachmentsService extends SavingsAttachmentsService {
  protected override readonly isBank = true;
}
