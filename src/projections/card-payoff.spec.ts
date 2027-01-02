import type { CardSums } from '../credit-cards/card-statement.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { cardPayoff } from './card-payoff.js';

const UNTIL = '2077-01-31';

describe('cardPayoff', () => {
  // 36.5 % a year is 0.1 % a day.
  const card = Object.assign(new CreditCard(), {
    creditLimit: '5000.00',
    interestRate: '36.50',
    lateInterestRate: null,
    overdraftRate: null,
    overdraftAmount: null,
    minimumPaymentRate: '10.00',
    closingDay: 5,
    paymentDay: 25,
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
  const payoff = (
    sums: CardSums,
    monthly: bigint | null,
    day = '2027-01-10',
    of = card,
  ) =>
    cardPayoff(of, sums, monthly, day, UNTIL).map(
      ({ date, amount, principal, isLast }) => [
        date,
        amount,
        principal,
        isLast,
      ],
    );

  it('pays each statement in full, with no interest', () => {
    expect(payoff(sumsOf('1500.00', '1000.00'), null)).toEqual([
      ['2027-01-25', 100_000n, 100_000n, false],
      ['2027-02-25', 50_000n, 50_000n, true],
    ]);
    // All was bought after the closing.
    expect(payoff(sumsOf('500.00', '0.00'), null)).toEqual([
      ['2027-02-25', 50_000n, 50_000n, true],
    ]);
  });

  it('pays less than the statement if there was a refund', () => {
    expect(payoff(sumsOf('800.00', '1000.00'), null)).toEqual([
      ['2027-01-25', 80_000n, 80_000n, true],
    ]);
  });

  it('charges the interest since the closing on what it does not pay', () => {
    expect(payoff(sumsOf('1000.00', '1000.00'), 50_000n)).toEqual([
      // 20 days on 1000.00: 20.00.
      ['2027-01-25', 50_000n, 48_000n, false],
      // 31 days on 520.00: 16.12.
      ['2027-02-25', 50_000n, 48_388n, false],
      // 28 days on 36.12: 1.01.
      ['2027-03-25', 3_713n, 3_612n, true],
    ]);
  });

  it('pays today what is overdue, with its late interest', () => {
    const late = Object.assign(new CreditCard(), card, {
      lateInterestRate: '36.50',
    });
    // 25 days on 1000.00, and 5 on the 100.00 of the minimum.
    expect(
      payoff(sumsOf('1200.00', '1000.00'), null, '2027-01-30', late),
    ).toEqual([
      ['2027-01-30', 102_550n, 100_000n, false],
      ['2027-02-25', 20_000n, 20_000n, true],
    ]);
  });

  it('waits for the next due date if the minimum was paid', () => {
    // 51 days on 900.00.
    expect(
      payoff(sumsOf('900.00', '1000.00', '100.00'), null, '2027-01-30'),
    ).toEqual([['2027-02-25', 94_590n, 90_000n, true]]);
  });

  it('never ends if it only pays the interest', () => {
    const payments = payoff(sumsOf('1000.00', '1000.00'), 2_000n);
    expect(payments).toHaveLength(601);
    expect(payments.at(-1)?.[3]).toBe(false);
  });

  it('goes back to the day of payment after a shorter month', () => {
    const last = Object.assign(new CreditCard(), card, { paymentDay: 31 });
    expect(
      payoff(sumsOf('1000.00', '0.00'), 50_000n, '2027-02-04', last).map(
        ([date]) => date,
      ),
    ).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('uses the money that comes once until there is none left', () => {
    const sums = sumsOf('500.00', '100.00');
    expect(
      cardPayoff(card, sums, 5_000n, '2027-01-10', UNTIL, 20_000n)
        .slice(0, 3)
        .map(({ amount }) => amount),
      // All of the statement with 50.00 of it, and the other 150.00 later.
    ).toEqual([10_000n, 20_000n, 5_000n]);
  });
});
