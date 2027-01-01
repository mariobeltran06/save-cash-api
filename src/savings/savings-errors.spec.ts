import { HttpException } from '@nestjs/common';
import * as errors from './savings-errors.js';

it.each([
  [errors.movementBeforeAccount, 400, errors.MOVEMENT_BEFORE_ACCOUNT],
  [errors.insufficientSavings, 400, errors.INSUFFICIENT_SAVINGS],
  [errors.payingAccountNotFound, 400, errors.SAVINGS_PAYMENT_ERRORS[0]],
  [errors.invalidSavingsPayment, 400, errors.INVALID_SAVINGS_PAYMENT],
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
  expect(error.message).toBe(documented?.message);
});
