import { InterestPeriod } from '../../loans/loan-enums.js';
import { SavingsAccount } from '../savings-account.entity.js';
import { SavingsPaidFor } from '../savings-enums.js';
import { SavingsMovement } from '../savings-movement.entity.js';
import { PayingAccountDto } from './paid-from-savings.dto.js';
import { SavingsAccountResponseDto } from './savings-account-response.dto.js';
import { SavingsMovementResponseDto } from './savings-movement-response.dto.js';

const accountOf = (change: Partial<SavingsAccount>): SavingsAccount =>
  Object.assign(new SavingsAccount(), {
    id: 'a',
    name: 'Emergencias',
    bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
    interestRate: null,
    interestPeriod: null,
    goalAmount: null,
    ...change,
  });

it.each([
  [null, null],
  ['1000.00', '396.50'],
  ['600.00', '0.00'],
])('says what is left for a goal of %s: %s', (goalAmount, goalRemaining) => {
  const account = accountOf({
    goalAmount,
    interestRate: '3.00',
    interestPeriod: InterestPeriod.Yearly,
  });
  const sums = { balance: '603.50', interestEarned: '3.50' };
  expect(SavingsAccountResponseDto.from(account, sums)).toMatchObject({
    ...sums,
    bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
    estimatedMonthlyInterest: '1.51',
    goalRemaining,
  });
});

it.each([
  [{}, null],
  [{ transactionId: 'x' }, SavingsPaidFor.Expense],
  [{ loanMovementId: 'x' }, SavingsPaidFor.Loan],
  [{ bankCreditPaymentId: 'x' }, SavingsPaidFor.BankCredit],
  [{ creditCardPaymentId: 'x' }, SavingsPaidFor.CreditCard],
  [{ pawnPaymentId: 'x' }, SavingsPaidFor.Pawn],
])('says what a movement with %o paid: %s', (paid, paidFor) => {
  const movement = Object.assign(new SavingsMovement(), {
    transactionId: null,
    loanMovementId: null,
    bankCreditPaymentId: null,
    creditCardPaymentId: null,
    pawnPaymentId: null,
    ...paid,
  });
  expect(SavingsMovementResponseDto.from(movement)).toMatchObject({
    paidFor,
    attachment: null,
  });
});

it('names the account that paid, if there is one', () => {
  const withdrawal = Object.assign(new SavingsMovement(), {
    account: accountOf({}),
  });
  expect(PayingAccountDto.from(withdrawal)).toEqual({
    id: 'a',
    name: 'Emergencias',
  });
  expect(PayingAccountDto.from(null)).toBeNull();
});
