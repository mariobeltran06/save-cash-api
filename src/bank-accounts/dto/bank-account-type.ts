import type { ApiPropertyOptions } from '@nestjs/swagger';
import { AccountType } from '../../savings/savings-enums.js';

/** The types of `/bank-accounts`. Savings have their own routes. */
export type BankAccountType = AccountType.Checking | AccountType.Simplified;
export const BANK_ACCOUNT_TYPES: AccountType[] = [
  AccountType.Checking,
  AccountType.Simplified,
];

/** How Swagger shows the type, wherever it is. */
export const BANK_ACCOUNT_TYPE = {
  enum: BANK_ACCOUNT_TYPES,
  enumName: 'BankAccountType',
} satisfies ApiPropertyOptions;
