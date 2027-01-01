import { fromCents, toCents } from '../common/money.js';
import { InterestPeriod } from '../loans/loan-enums.js';
import type { SavingsAccount } from './savings-account.entity.js';
import type { SavingsGoal } from './savings-goal.entity.js';

/** How many months back the pace of saving is measured. */
export const PACE_MONTHS = 3;

/** What an account has and how it grows, at the end of one day. */
export interface AccountMoney {
  account: Pick<SavingsAccount, 'date' | 'interestRate' | 'interestPeriod'>;
  balance: string;
  /** Deposits less withdrawals of the last `PACE_MONTHS`. Can be negative. */
  recentlySaved: string;
  /** For each active goal, by its id, what the goals before it take. */
  takenBefore: Map<string, string>;
}

export interface GoalProgress {
  savedAmount: string;
  remainingAmount: string;
  /** Whole percentage, rounded down: 100 only when nothing is left. */
  progress: number;
  /** What to save each month to arrive on time, or null if it doesn't apply. */
  monthlyAmount: string | null;
  /** An estimate of the whole account on the target date. */
  projectedBalance: string | null;
  /** Whether that is enough for this goal and the ones before it. */
  isOnTrack: boolean | null;
}

export function progressOf(
  goal: Pick<SavingsGoal, 'id' | 'amount' | 'targetDate' | 'completedAt'>,
  money: AccountMoney,
  day: string,
): GoalProgress {
  const amount = toCents(goal.amount);
  if (goal.completedAt) {
    return {
      savedAmount: goal.amount,
      remainingAmount: '0.00',
      progress: 100,
      monthlyAmount: null,
      projectedBalance: null,
      isOnTrack: null,
    };
  }
  const before = toCents(money.takenBefore.get(goal.id) ?? '0.00');
  const free = toCents(money.balance) - before;
  const saved = free < 0n ? 0n : free < amount ? free : amount;
  const remaining = amount - saved;
  const months =
    goal.targetDate !== null && goal.targetDate >= day
      ? monthsBetween(day, goal.targetDate)
      : null;
  const projected = months === null ? null : project(money, day, months);
  return {
    savedAmount: fromCents(saved),
    remainingAmount: fromCents(remaining),
    progress: Number((saved * 100n) / amount),
    monthlyAmount:
      months === null || remaining === 0n
        ? null
        : fromCents(divideUp(remaining, startedMonths(months))),
    projectedBalance: projected === null ? null : fromCents(projected),
    isOnTrack: projected === null ? null : projected >= before + amount,
  };
}

/**
 * What the account would have after `months`, in cents, if the user keeps
 * saving at the recent pace and the bank pays its rate, compounded each month.
 * Only an estimate, so it goes in floating point. Null if it's out of range.
 */
function project(
  { account, balance, recentlySaved }: AccountMoney,
  day: string,
  months: number,
): bigint | null {
  // A new account has less history than that.
  const measured = Math.min(
    Number(startedMonths(monthsBetween(account.date, day))),
    PACE_MONTHS,
  );
  const pace = Number(toCents(recentlySaved)) / measured;
  const rate =
    Number(account.interestRate ?? 0) /
    (account.interestPeriod === InterestPeriod.Yearly ? 1200 : 100);
  const growth = (1 + rate) ** months;
  const deposits = pace * (rate === 0 ? months : (growth - 1) / rate);
  const cents = Math.round(Number(toCents(balance)) * growth + deposits);
  if (cents <= 0) return 0n;
  return Number.isSafeInteger(cents) ? BigInt(cents) : null;
}

/** Whole calendar months, and the days that are left as thirtieths. */
function monthsBetween(from: string, to: string): number {
  const [fromYear = 0, fromMonth = 0, fromDay = 0] = from
    .split('-')
    .map(Number);
  const [toYear = 0, toMonth = 0, toDay = 0] = to.split('-').map(Number);
  return (
    (toYear - fromYear) * 12 + toMonth - fromMonth + (toDay - fromDay) / 30
  );
}

/** A month that has started counts whole, so there is always one at least. */
const startedMonths = (months: number): bigint =>
  BigInt(Math.max(Math.ceil(months), 1));

const divideUp = (cents: bigint, by: bigint): bigint => (cents + by - 1n) / by;
