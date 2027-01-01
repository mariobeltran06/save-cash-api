import { fromCents, toCents } from '../common/money.js';
import type { SavingsAccount } from './savings-account.entity.js';
import type { SavingsGoal } from './savings-goal.entity.js';
import {
  grow,
  monthlyPace,
  monthlyRateOf,
  monthsBetween,
  startedMonths,
} from './savings-growth.js';

/** What an account has and how it grows, at the end of one day. */
export interface AccountMoney {
  account: Pick<SavingsAccount, 'date' | 'interestRate' | 'interestPeriod'>;
  balance: string;
  /** From `findRecentlySaved()`. Can be negative. */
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
        : fromCents(divideUp(remaining, BigInt(startedMonths(months)))),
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
  const growth = grow(
    { balance: Number(toCents(balance)), earned: 0 },
    monthlyPace(recentlySaved, account.date, day),
    monthlyRateOf(account),
    months,
  );
  const cents = Math.round(growth.balance);
  return Number.isSafeInteger(cents) ? BigInt(cents) : null;
}

const divideUp = (cents: bigint, by: bigint): bigint => (cents + by - 1n) / by;
