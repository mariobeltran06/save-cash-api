import type { CardSums } from '../credit-cards/card-statement.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { cardDues } from './card-dues.js';

describe('cardDues', () => {
  const card = Object.assign(new CreditCard(), {
    closingDay: 5,
    paymentDay: 25,
    minimumPaymentRate: '10.00',
  });
  const sumsOf = (
    balance: string,
    statementBalance: string,
    paidSince = '0.00',
  ): CardSums => ({
    balance,
    statementBalance,
    paidSince,
    cashback: '0.00',
    points: '0.00',
    miles: '0.00',
  });
  const open = (date: string, amount: bigint) => ({
    date,
    amount,
    minimumAmount: null,
    isEstimated: true,
  });
  const closed = (amount: bigint, minimumAmount: string | null) => ({
    date: '2027-01-25',
    amount,
    minimumAmount,
    isEstimated: false,
  });

  it('asks for the closed statement and for the open one', () => {
    const sums = sumsOf('250.00', '200.00', '5.00');
    const dues = [closed(19500n, '15.00'), open('2027-02-25', 5500n)];
    expect(cardDues(card, sums, '2027-01-10')).toEqual(dues);
    // It's still on time on the due date, and overdue on the next day.
    expect(cardDues(card, sums, '2027-01-25')).toEqual(dues);
    expect(cardDues(card, sums, '2027-01-26')).toEqual(dues);
  });

  it('leaves the rest for the next date once the minimum was paid', () => {
    const sums = sumsOf('180.00', '200.00', '20.00');
    expect(cardDues(card, sums, '2027-01-25')).toEqual([
      closed(18000n, '0.00'),
    ]);
    expect(cardDues(card, sums, '2027-01-26')).toEqual([
      open('2027-02-25', 18000n),
    ]);
  });

  it('needs the whole statement if the card has no minimum', () => {
    const noMinimum = Object.assign(new CreditCard(), card, {
      minimumPaymentRate: null,
    });
    const sums = sumsOf('180.00', '200.00', '20.00');
    expect(cardDues(noMinimum, sums, '2027-01-26')).toEqual([
      closed(18000n, null),
    ]);
  });

  it('never asks for more than what is owed after a refund', () => {
    expect(cardDues(card, sumsOf('8.00', '200.00'), '2027-01-10')).toEqual([
      closed(800n, '8.00'),
    ]);
  });
});
