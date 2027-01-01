import { CreditCard } from '../credit-cards/credit-card.entity.js';
import type { CardEvent } from '../credit-cards/card-balance.js';
import { InterestPeriod, LoanFrequency } from '../loans/loan-enums.js';
import { Loan } from '../loans/loan.entity.js';
import { Pawn } from '../pawns/pawn.entity.js';
import {
  cardPayments,
  loanPayments,
  pawnPayments,
} from './expected-payments.js';

const DAY = '2027-01-10';
const MONTHS = ['2027-01', '2027-02', '2027-03'];

const debtPayment = (
  date: string,
  amount: bigint,
  principal = amount,
  isLast = false,
) => ({ date, amount, principal, insurance: 0n, isLast });

describe('loanPayments', () => {
  const loan = Object.assign(new Loan(), {
    amount: '100.00',
    addedAmount: '0.00',
    paidAmount: '0.00',
    prepaidPrincipal: '0.00',
    remainingPrincipal: '100.00',
    interestAmount: '0.00',
    interestRate: '0.00',
    interestPeriod: null,
    installmentAmount: '40.00',
    frequency: LoanFrequency.Monthly,
    date: '2027-01-05',
    settledOn: '2027-01-05',
    firstPaymentDate: '2027-01-31',
  });

  it('pays each installment on its date until nothing is owed', () => {
    expect(loanPayments(loan, DAY, '2027-12-31')).toEqual([
      debtPayment('2027-01-31', 4000n),
      debtPayment('2027-02-28', 4000n),
      debtPayment('2027-03-31', 2000n, 2000n, true),
    ]);
    expect(loanPayments(loan, DAY, '2027-02-27')).toHaveLength(1);
  });

  it('pays what is overdue today, without the part already paid', () => {
    const late = Object.assign(new Loan(), loan, {
      date: '2026-11-05',
      firstPaymentDate: '2026-11-30',
      paidAmount: '10.00',
      remainingPrincipal: '90.00',
      settledOn: '2026-11-30',
    });
    expect(loanPayments(late, DAY, '2027-12-31')).toEqual([
      debtPayment(DAY, 3000n),
      debtPayment(DAY, 4000n),
      debtPayment('2027-01-30', 2000n, 2000n, true),
    ]);
  });

  it('charges the interest of each month', () => {
    const costly = Object.assign(new Loan(), loan, {
      interestRate: '10.00',
      interestPeriod: InterestPeriod.Monthly,
    });
    // 60.00 and 6.00 on February 5th; 26.00 and 2.60 on March 5th.
    expect(loanPayments(costly, DAY, '2027-12-31')).toEqual([
      debtPayment('2027-01-31', 4000n),
      debtPayment('2027-02-28', 4000n, 3400n),
      debtPayment('2027-03-31', 2860n, 2600n, true),
    ]);
  });
});

it('recovers a pawn on its last day, if that is in the period', () => {
  const pawn = Object.assign(new Pawn(), {
    amount: '200.00',
    interestRate: '0.00',
    date: '2027-01-05',
    dueDate: '2027-03-05',
  });
  const paid = [{ amount: '50.00', date: '2027-01-08' }] as Parameters<
    typeof pawnPayments
  >[1];
  expect(pawnPayments(pawn, paid, '2027-03-31')).toEqual([
    debtPayment('2027-03-05', 15000n, 15000n, true),
  ]);
  expect(pawnPayments(pawn, paid, '2027-02-28')).toEqual([]);
});

describe('cardPayments', () => {
  const card = Object.assign(new CreditCard(), {
    id: 'card',
    initialBalance: '200.00',
    closingDay: 5,
    paymentDay: 25,
    date: '2027-01-08',
  });
  const event = (
    date: string,
    kind: CardEvent['kind'],
    amount: string,
  ): CardEvent => ({
    cardId: 'card',
    initialBalance: card.initialBalance,
    date,
    kind,
    amount,
  });
  const NOTHING = MONTHS.map((month) => ({ month, in: 0n, out: 0n }));

  it('only takes the initial debt, on its due date', () => {
    const recorded = [
      event('2027-01-09', 'expense', '80.00'),
      event('2027-01-10', 'payment', '100.00'),
    ];
    const purchases = [{ cardId: 'card', date: '2027-02-01', amount: 5000n }];
    // It closes on February 5th, and 20.00 of it were paid.
    expect(cardPayments([card], recorded, purchases, DAY, MONTHS)).toEqual([
      NOTHING[0],
      { month: '2027-02', in: 0n, out: 18000n },
      NOTHING[2],
    ]);
  });

  it('takes nothing for a card whose purchases are all expenses', () => {
    const clean = Object.assign(new CreditCard(), card, {
      initialBalance: '0.00',
    });
    const recorded = [
      { ...event('2027-01-09', 'expense', '80.00'), initialBalance: '0.00' },
    ];
    expect(cardPayments([clean], recorded, [], DAY, MONTHS)).toEqual(NOTHING);
  });

  it('pays today what is overdue, and never mixes the cards', () => {
    // Its statement closed on December 5th, and was due on the 25th.
    const late = Object.assign(new CreditCard(), card, { date: '2026-12-01' });
    const other = { ...event('2027-01-09', 'payment', '150.00'), cardId: 'x' };
    const nextDay = '2027-01-04';
    expect(
      cardPayments([late], [other], [], nextDay, MONTHS).map(({ out }) => out),
    ).toEqual([20000n, 0n, 0n]);
  });

  it('gives back what was paid before buying', () => {
    const recorded = [event('2027-01-09', 'payment', '230.00')];
    const purchases = [{ cardId: 'card', date: '2027-03-01', amount: 5000n }];
    expect(cardPayments([card], recorded, purchases, DAY, MONTHS)).toEqual([
      NOTHING[0],
      NOTHING[1],
      { month: '2027-03', in: 3000n, out: 0n },
    ]);
  });
});
