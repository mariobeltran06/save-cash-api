import { fromCents, toCents } from '../common/money.js';
import { InvestmentMovementType } from '../investments/investment-enums.js';
import type { InvestmentMovement } from '../investments/investment-movement.entity.js';
import type { Investment } from '../investments/investment.entity.js';
import { dayOfMonth } from '../loans/loan-schedule.js';
import type { SavingsAccount } from '../savings/savings-account.entity.js';
import {
  grow,
  growOver,
  monthlyPace,
  monthlyRateOf,
  monthsBetween,
  PACE_MONTHS,
} from '../savings/savings-growth.js';
import { maturityAmount } from '../term-deposits/deposit-terms.js';
import type {
  InvestmentScenarioDto,
  ProjectedInvestmentsDto,
} from './dto/investments-projection.dto.js';
import { lastDayOf } from './months.js';

/** All in cents. */
export interface ProjectedMoney {
  balance: bigint;
  /** What the interest adds from today to the end of the month. */
  interest: bigint;
}

/** At the end of each month. The same numbers as the goals of the account. */
export function projectAccount(
  {
    account,
    balance,
    recentlySaved,
    extra = 0n,
  }: {
    account: Pick<SavingsAccount, 'date' | 'interestRate' | 'interestPeriod'>;
    balance: string;
    recentlySaved: string;
    /** What would be put in each month besides the usual, in cents. */
    extra?: bigint;
  },
  day: string,
  months: string[],
): ProjectedMoney[] {
  return growOver(
    Number(toCents(balance)),
    monthlyPace(recentlySaved, account.date, day) + Number(extra),
    monthlyRateOf(account),
    timesOf(day, months),
  ).map((growth) => ({
    balance: toWhole(growth.balance),
    interest: toWhole(growth.earned),
  }));
}

/**
 * What a deposit has on a day, in cents. The bank pays on the due date, and from
 * then on the money stays as it is.
 */
export const depositOn = (
  deposit: Parameters<typeof maturityAmount>[0],
  day: string,
): bigint =>
  toCents(deposit.dueDate <= day ? maturityAmount(deposit) : deposit.amount);

type Movement = Pick<
  InvestmentMovement,
  'type' | 'amount' | 'totalValue' | 'date' | 'isOpening'
>;

export interface InvestmentNow {
  /** In cents. */
  value: bigint;
  /** What the user adds each month, in cents and with decimals. */
  pace: number;
}

/**
 * What is known of an investment today. Only a withdrawal says what it's worth,
 * so its value is what the last one left, and what was added later. The pace is
 * what was added in the last months, without what opened it. `movements` come
 * in the order of the ledger.
 */
export function investmentNow(
  { date }: Pick<Investment, 'date'>,
  movements: Movement[],
  day: string,
): InvestmentNow {
  const [year = 0, month = 0, number = 0] = day.split('-').map(Number);
  const from = dayOfMonth(year, month - PACE_MONTHS, number)
    .toISOString()
    .slice(0, 10);
  let value = 0n;
  let recently = 0n;
  let isClosed = false;
  for (const {
    type,
    amount,
    totalValue,
    isOpening,
    ...movement
  } of movements) {
    const moved = toCents(amount);
    if (type === InvestmentMovementType.Withdrawal) {
      value = toCents(totalValue ?? amount) - moved;
      isClosed = value === 0n;
      continue;
    }
    value += moved;
    if (!isOpening && movement.date > from) recently += moved;
  }
  return isClosed
    ? { value: 0n, pace: 0 }
    : { value, pace: monthlyPace(fromCents(recently), date, day) };
}

/** The yearly returns of the three cases, in hundredths of a percent. */
export interface Returns {
  low: bigint;
  expected: bigint;
  high: bigint;
}

/** Nobody can lose more than everything. */
export function returnsOf(expected: bigint, margin: bigint): Returns {
  const low = expected - margin;
  return {
    low: low < -10_000n ? -10_000n : low,
    expected,
    high: expected + margin,
  };
}

/** At the end of a month, in each case. */
export function projectInvestments(
  { value, pace }: InvestmentNow,
  returns: Returns,
  day: string,
  month: string,
): ProjectedInvestmentsDto {
  const time = monthsBetween(day, lastDayOf(month));
  const contributed = toWhole(pace * time);
  const scenario = (yearly: bigint): InvestmentScenarioDto => {
    // A yearly return of 8 % gives exactly 8 % after 12 months.
    const rate = (1 + Number(yearly) / 10_000) ** (1 / 12) - 1;
    const start = { balance: Number(value), earned: 0 };
    const total = toWhole(grow(start, pace, rate, time).balance);
    return {
      value: fromCents(total),
      gain: fromCents(total - value - contributed),
    };
  };
  return {
    month,
    contributed: fromCents(contributed),
    low: scenario(returns.low),
    expected: scenario(returns.expected),
    high: scenario(returns.high),
  };
}

/** All the investments together, each one with its own return. */
export function addInvestments(
  month: string,
  rows: ProjectedInvestmentsDto[],
): ProjectedInvestmentsDto {
  const total = (amountOf: (row: ProjectedInvestmentsDto) => string): string =>
    fromCents(sum(rows, (row) => toCents(amountOf(row))));
  const scenario = (name: keyof Returns): InvestmentScenarioDto => ({
    value: total((row) => row[name].value),
    gain: total((row) => row[name].gain),
  });
  return {
    month,
    contributed: total((row) => row.contributed),
    low: scenario('low'),
    expected: scenario('expected'),
    high: scenario('high'),
  };
}

export const sum = <T>(items: T[], amountOf: (item: T) => bigint): bigint =>
  items.reduce((total, item) => total + amountOf(item), 0n);

/** From `day` to the end of each month, in months. */
const timesOf = (day: string, months: string[]): number[] =>
  months.map((month) => monthsBetween(day, lastDayOf(month)));

export const toWhole = (cents: number): bigint => BigInt(Math.round(cents));
