import { InterestPeriod } from '../../loans/loan-enums.js';
import { SavingsAccount } from '../savings-account.entity.js';
import {
  AccountType,
  SavingsGoalStatus,
  SavingsMovementType,
  SavingsPaidFor,
} from '../savings-enums.js';
import { SavingsGoal } from '../savings-goal.entity.js';
import { SavingsMovement } from '../savings-movement.entity.js';
import { PayingAccountDto } from './paid-from-savings.dto.js';
import { SavingsAccountResponseDto } from './savings-account-response.dto.js';
import { SavingsGoalResponseDto } from './savings-goal-response.dto.js';
import { SavingsMovementResponseDto } from './savings-movement-response.dto.js';

const accountOf = (change: Partial<SavingsAccount>): SavingsAccount =>
  Object.assign(new SavingsAccount(), {
    id: 'a',
    type: AccountType.Savings,
    name: 'Emergencias',
    bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
    interestRate: null,
    interestPeriod: null,
    ...change,
  });

it('says what the account has and what it earns', () => {
  const account = accountOf({
    interestRate: '3.00',
    interestPeriod: InterestPeriod.Yearly,
  });
  const sums = { balance: '603.50', interestEarned: '3.50' };
  expect(SavingsAccountResponseDto.from(account, sums)).toMatchObject({
    ...sums,
    bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
    estimatedMonthlyInterest: '1.51',
  });
});

it.each([
  [{}, null],
  [{ transactionId: 'x' }, SavingsPaidFor.Expense],
  [
    { transactionId: 'x', type: SavingsMovementType.Deposit },
    SavingsPaidFor.Income,
  ],
  [{ loanMovementId: 'x' }, SavingsPaidFor.Loan],
  [{ bankCreditPaymentId: 'x' }, SavingsPaidFor.BankCredit],
  [{ creditCardPaymentId: 'x' }, SavingsPaidFor.CreditCard],
  [{ pawnPaymentId: 'x' }, SavingsPaidFor.Pawn],
  [{ termDepositId: 'x' }, SavingsPaidFor.TermDeposit],
  [{ termDepositPayoutId: 'x' }, SavingsPaidFor.TermDeposit],
  [{ investmentMovementId: 'x' }, SavingsPaidFor.Investment],
])('says what a movement with %o paid: %s', (paid, paidFor) => {
  const movement = Object.assign(new SavingsMovement(), {
    transactionId: null,
    loanMovementId: null,
    bankCreditPaymentId: null,
    creditCardPaymentId: null,
    pawnPaymentId: null,
    termDepositId: null,
    termDepositPayoutId: null,
    investmentMovementId: null,
    ...paid,
  });
  expect(SavingsMovementResponseDto.from(movement)).toMatchObject({
    paidFor,
    attachment: null,
  });
});

it('names the account that paid, in the field of its kind', () => {
  const movementOf = (type: AccountType) =>
    Object.assign(new SavingsMovement(), { account: accountOf({ type }) });
  const named = { id: 'a', name: 'Emergencias' };
  expect(PayingAccountDto.from(movementOf(AccountType.Savings))).toEqual({
    savingsAccount: named,
    bankAccount: null,
  });
  expect(PayingAccountDto.from(movementOf(AccountType.Checking))).toEqual({
    savingsAccount: null,
    bankAccount: named,
  });
  expect(PayingAccountDto.from(null)).toEqual({
    savingsAccount: null,
    bankAccount: null,
  });
});

it.each([
  [null, SavingsGoalStatus.Active, '250.00'],
  [new Date(), SavingsGoalStatus.Completed, '600.00'],
])('a goal completed at %s is %s', (completedAt, status, savedAmount) => {
  const goal = Object.assign(new SavingsGoal(), {
    id: 'g',
    name: 'Viaje',
    amount: '600.00',
    targetDate: null,
    completedAt,
  });
  const money = {
    account: accountOf({ date: '2026-01-05' }),
    balance: '250.00',
    recentlySaved: '0.00',
    takenBefore: new Map([['g', '0.00']]),
  };
  expect(SavingsGoalResponseDto.from(goal, money, '2026-02-15')).toMatchObject({
    name: 'Viaje',
    status,
    savedAmount,
    completedAt,
  });
});
