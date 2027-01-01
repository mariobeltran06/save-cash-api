import { toCents } from '../common/money.js';
import { InterestPeriod } from '../loans/loan-enums.js';
import type { SavingsAccount } from './savings-account.entity.js';

/** How many months back the pace of saving is measured. */
export const PACE_MONTHS = 3;

/** In cents, but with decimals: round them only to show them. */
export interface Growth {
  balance: number;
  /** All that was earned since the start. Negative in a loss. */
  earned: number;
}

/**
 * How money grows in some months if `pace` is added each month and it earns
 * `rate`, as a fraction, compounded each month. Once it's empty, it stays empty.
 * Only an estimate, so it goes in floating point.
 */
export function grow(
  { balance, earned }: Growth,
  pace: number,
  rate: number,
  months: number,
): Growth {
  const growth = (1 + rate) ** months;
  const added = pace * (rate === 0 ? months : (growth - 1) / rate);
  const next = balance * growth + added;
  return next <= 0
    ? { balance: 0, earned }
    : { balance: next, earned: earned + (next - balance - pace * months) };
}

/**
 * The same from `start`, with one result for each of `times`, which are months
 * since the start, in order.
 */
export function growOver(
  start: number,
  pace: number,
  rate: number,
  times: number[],
): Growth[] {
  let now: Growth = { balance: start, earned: 0 };
  let before = 0;
  return times.map((time) => {
    now = grow(now, pace, rate, time - before);
    before = time;
    return now;
  });
}

/** What each month adds, in cents. A new account has less history than that. */
export const monthlyPace = (
  recently: string,
  since: string,
  day: string,
): number =>
  Number(toCents(recently)) /
  Math.min(startedMonths(monthsBetween(since, day)), PACE_MONTHS);

/** As a fraction. The yearly rates go in twelfths. */
export const monthlyRateOf = ({
  interestRate,
  interestPeriod,
}: Pick<SavingsAccount, 'interestRate' | 'interestPeriod'>): number =>
  Number(interestRate ?? 0) /
  (interestPeriod === InterestPeriod.Yearly ? 1200 : 100);

/** Whole calendar months, and the days that are left as thirtieths. */
export function monthsBetween(from: string, to: string): number {
  const [fromYear = 0, fromMonth = 0, fromDay = 0] = from
    .split('-')
    .map(Number);
  const [toYear = 0, toMonth = 0, toDay = 0] = to.split('-').map(Number);
  return (
    (toYear - fromYear) * 12 + toMonth - fromMonth + (toDay - fromDay) / 30
  );
}

/** A month that has started counts whole, so there is always one at least. */
export const startedMonths = (months: number): number =>
  Math.max(Math.ceil(months), 1);
