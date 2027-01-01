import { Injectable } from '@nestjs/common';
import { AccountsService } from './accounts.service.js';
import { savingsAccountNotFound } from './savings-errors.js';

@Injectable()
export class SavingsService extends AccountsService {
  protected readonly isBank = false;
  protected readonly notFound = savingsAccountNotFound;
}
