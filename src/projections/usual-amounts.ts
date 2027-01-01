import { toCents } from '../common/money.js';
import { today } from '../common/today.js';
import { RecurringFrequency } from '../recurring-transactions/recurring-enums.js';
import type { RecurringTransaction } from '../recurring-transactions/recurring-transaction.entity.js';
import { TransactionType } from '../transactions/transaction-type.js';
import type { Transaction } from '../transactions/transaction.entity.js';
import { addMonths, monthOf } from './months.js';

/** How many months the average looks at, before the current one. */
export const AVERAGE_MONTHS = 3;

/** An expense or income that no recurring one recorded. */
export type ManualTransaction = Pick<
  Transaction,
  'date' | 'type' | 'categoryId' | 'description'
> & { amount: string };

type Plan = Pick<
  RecurringTransaction,
  'type' | 'name' | 'amount' | 'categoryId' | 'frequency' | 'createdAt'
>;

const TIMES_A_MONTH: Record<RecurringFrequency, number> = {
  [RecurringFrequency.Daily]: 31,
  [RecurringFrequency.Weekly]: 5,
  [RecurringFrequency.Biweekly]: 2,
  [RecurringFrequency.Monthly]: 1,
  [RecurringFrequency.Yearly]: 1,
};

/**
 * Leaves out what the user recorded by hand before making it recurring, such as
 * the salary of the last months: it's in the plan now, and in the average it
 * would count twice. It's the same type, up to 20 % more or less, and in the
 * same category or with the same name. Each month, the closest amounts go
 * first, and no more of them than the times that the plan happens.
 */
export function withoutPlanned(
  manual: ManualTransaction[],
  plans: Plan[],
): ManualTransaction[] {
  const planned = new Set<ManualTransaction>();
  for (const plan of plans) {
    const amount = toCents(plan.amount);
    const createdOn = today(plan.createdAt);
    const distance = (transaction: ManualTransaction): bigint => {
      const difference = toCents(transaction.amount) - amount;
      return difference < 0n ? -difference : difference;
    };
    const found = manual
      .filter(
        (transaction) =>
          !planned.has(transaction) &&
          transaction.date < createdOn &&
          transaction.type === plan.type &&
          5n * distance(transaction) <= amount &&
          (transaction.categoryId === plan.categoryId ||
            nameOf(transaction.description) === nameOf(plan.name)),
      )
      .sort((a, b) => Number(distance(a) - distance(b)));
    const times = new Map<string, number>();
    for (const transaction of found) {
      const month = monthOf(transaction.date);
      const count = times.get(month) ?? 0;
      if (count === TIMES_A_MONTH[plan.frequency]) continue;
      times.set(month, count + 1);
      planned.add(transaction);
    }
  }
  return manual.filter((transaction) => !planned.has(transaction));
}

const nameOf = (text: string | null): string | undefined =>
  text?.trim().toLowerCase();

/** The sum of a month, in cents. */
export const sumOf = (
  manual: ManualTransaction[],
  type: TransactionType,
  month: string,
): bigint =>
  manual.reduce(
    (sum, transaction) =>
      transaction.type === type && monthOf(transaction.date) === month
        ? sum + toCents(transaction.amount)
        : sum,
    0n,
  );

/**
 * The whole months before `month` to take the average of. Someone who started
 * to record 2 months ago has 2, so that the empty ones don't lower it.
 */
export function monthsOfHistory(
  firstDate: string | null,
  month: string,
): string[] {
  if (firstDate === null) return [];
  return Array.from({ length: AVERAGE_MONTHS }, (_, index) =>
    addMonths(month, index - AVERAGE_MONTHS),
  ).filter((past) => past >= monthOf(firstDate));
}

/** What is usual in a month, in cents, to the nearest one. */
export function averageOf(
  manual: ManualTransaction[],
  type: TransactionType,
  months: string[],
): bigint {
  const count = BigInt(months.length);
  if (count === 0n) return 0n;
  const sum = months.reduce(
    (total, month) => total + sumOf(manual, type, month),
    0n,
  );
  return (2n * sum + count) / (2n * count);
}
