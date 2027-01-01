import { HttpException } from '@nestjs/common';
import * as errors from './savings-errors.js';

it.each([
  [errors.movementBeforeAccount, 400, errors.MOVEMENT_BEFORE_ACCOUNT],
  [errors.insufficientSavings, 400, errors.INSUFFICIENT_SAVINGS],
  [errors.insufficientFunds, 400, errors.INSUFFICIENT_FUNDS],
  [errors.overdraftNotAllowed, 400, errors.OVERDRAFT_NOT_ALLOWED],
  [errors.twoAccounts, 400, errors.TWO_ACCOUNTS],
  [
    () => errors.payingAccountNotFound({ isBank: false }),
    400,
    errors.SAVINGS_ACCOUNT_NOT_FOUND,
  ],
  [
    () => errors.payingAccountNotFound({ isBank: true }),
    400,
    errors.BANK_ACCOUNT_NOT_FOUND,
  ],
  [
    () => errors.invalidAccountPayment({ isBank: false }),
    400,
    errors.INVALID_SAVINGS_PAYMENT,
  ],
  [
    () => errors.invalidAccountPayment({ isBank: true }),
    400,
    errors.INVALID_BANK_ACCOUNT_PAYMENT,
  ],
  [errors.bankAccountNotFound, 404, { message: 'Bank account not found' }],
  [errors.closedAccountWithMoney, 409, errors.CLOSED_ACCOUNT_WITH_MONEY],
  [errors.closedSavingsAccount, 409, errors.CLOSED_SAVINGS_ACCOUNT],
  [errors.targetDatePast, 400, errors.TARGET_DATE_PAST],
  [errors.paymentWithdrawal, 409, errors.PAYMENT_WITHDRAWAL],
  [
    errors.savingsAccountNotFound,
    404,
    { message: 'Savings account not found' },
  ],
  [errors.savingsGoalNotFound, 404, { message: 'Savings goal not found' }],
  [errors.savingsMovementNotFound, 404, { message: 'Movement not found' }],
])('%o answers what Swagger shows', (create, status, documented) => {
  const error: HttpException = create();
  expect(error.getStatus()).toBe(status);
  expect(error.message).toBe(documented.message);
});
