import { InvestmentMovementType } from '../investments/investment-enums.js';
import { InterestPeriod } from '../loans/loan-enums.js';
import { InterestPayment } from '../term-deposits/deposit-enums.js';
import {
  depositOn,
  investmentNow,
  projectAccount,
  projectInvestments,
  returnsOf,
} from './wealth.js';

const DAY = '2026-02-28';
const { Contribution, Withdrawal } = InvestmentMovementType;

describe('projectAccount', () => {
  const project = (recentlySaved: string, interestRate: string | null) =>
    projectAccount(
      {
        account: {
          date: '2025-01-01',
          interestRate,
          interestPeriod: InterestPeriod.Monthly,
        },
        balance: '1000.00',
        recentlySaved,
      },
      '2026-02-28',
      ['2026-02', '2027-02'],
    );

  it('tells the interest from what is put in', () => {
    // 1000 × 1.01¹² + 100 × (1.01¹² − 1) ÷ 0.01
    expect(project('300.00', '1.00')).toEqual([
      { balance: 100_000n, interest: 0n },
      { balance: 239_508n, interest: 19_508n },
    ]);
  });

  it('never goes below zero, nor earns anything from there', () => {
    expect(project('-900.00', null)[1]).toEqual({ balance: 0n, interest: 0n });
  });
});

it.each([
  [InterestPayment.AtMaturity, '2026-04-10', 36_500n],
  [InterestPayment.AtMaturity, '2026-04-11', 37_500n],
  [InterestPayment.AtMaturity, '2027-04-11', 37_500n],
  [InterestPayment.Monthly, '2026-04-11', 36_500n],
])('a deposit that pays %s has on %s %s cents', (interestPayment, day, has) => {
  const deposit = {
    amount: '365.00',
    interestRate: '10.00',
    date: '2026-01-01',
    dueDate: '2026-04-11',
    interestPayment,
  };
  expect(depositOn(deposit, day)).toBe(has);
});

describe('investmentNow', () => {
  const move = (
    type: InvestmentMovementType,
    amount: string,
    date: string,
    totalValue: string | null = null,
  ) => ({ type, amount, date, totalValue, isOpening: false });
  const opening = {
    ...move(Contribution, '1000.00', '2025-01-01'),
    isOpening: true,
  };
  const now = (...movements: ReturnType<typeof move>[]) =>
    investmentNow({ date: opening.date }, [opening, ...movements], DAY);

  it('is what was put in while nothing says what it is worth', () => {
    expect(
      now(
        move(Contribution, '60.00', '2025-11-28'),
        move(Contribution, '90.00', '2025-11-29'),
      ),
    ).toEqual({ value: 115_000n, pace: 3000 });
  });

  it('starts from what the last withdrawal left', () => {
    expect(
      now(
        move(Withdrawal, '200.00', '2025-06-01', '1500.00'),
        move(Contribution, '30.00', '2026-01-01'),
      ),
    ).toEqual({ value: 133_000n, pace: 1000 });
  });

  it('is closed by a withdrawal that does not say what it was worth', () => {
    expect(now(move(Withdrawal, '200.00', '2026-01-01'))).toEqual({
      value: 0n,
      pace: 0,
    });
  });

  it('is nothing once it is closed, whatever was put in', () => {
    expect(
      now(
        move(Contribution, '30.00', '2026-01-01'),
        move(Withdrawal, '0.00', '2026-02-01', '0.00'),
      ),
    ).toEqual({ value: 0n, pace: 0 });
  });
});

describe('projectInvestments', () => {
  it('never expects to lose more than everything', () => {
    expect(returnsOf(500n, 20_000n).low).toBe(-10_000n);
  });

  it('can lose money, but never more than all of it', () => {
    expect(returnsOf(300n, 500n)).toEqual({
      low: -200n,
      expected: 300n,
      high: 800n,
    });
    const all = returnsOf(0n, 10_000n);
    const now = { value: 100_000n, pace: 0 };
    expect(projectInvestments(now, all, DAY, '2027-02')).toMatchObject({
      low: { value: '0.00', gain: '-1000.00' },
      expected: { value: '1000.00', gain: '0.00' },
      high: { value: '2000.00', gain: '1000.00' },
    });
    expect(all.low).toBe(-10_000n);
  });

  it('adds the same each month in all the cases', () => {
    const now = { value: 100_000n, pace: 5000 };
    const atEndOf = (month: string) =>
      projectInvestments(now, returnsOf(0n, 0n), DAY, month);
    expect(atEndOf('2026-02')).toMatchObject({
      contributed: '0.00',
      expected: { value: '1000.00', gain: '0.00' },
    });
    // To April 30 there are 2 months and 2 thirtieths.
    expect(atEndOf('2026-04')).toMatchObject({
      contributed: '103.33',
      low: { value: '1103.33', gain: '0.00' },
      high: { value: '1103.33', gain: '0.00' },
    });
  });
});
