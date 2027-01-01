import { fromCents, toCents } from '../common/money.js';
import { dayOfMonth } from '../loans/loan-schedule.js';
import {
  DepositTermUnit,
  InterestPayment,
  TermDepositStatus,
} from './deposit-enums.js';
import type { TermDeposit } from './term-deposit.entity.js';

/** About 10 years, in each unit. */
export const MAX_TERM: Record<DepositTermUnit, number> = {
  [DepositTermUnit.Days]: 3650,
  [DepositTermUnit.Months]: 120,
  [DepositTermUnit.Years]: 10,
};

const DAY = 24 * 60 * 60 * 1000;

export const daysBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / DAY;

/**
 * The day on which the term ends. A month without that day uses its last one.
 * Null if the term is too long, or goes past the year 9999.
 */
export function dueDateOf({
  date,
  term,
  termUnit,
}: Pick<TermDeposit, 'date' | 'term' | 'termUnit'>): string | null {
  if (term > MAX_TERM[termUnit]) return null;
  const [year = 0, month = 0, day = 0] = date.split('-').map(Number);
  const due =
    termUnit === DepositTermUnit.Days
      ? new Date(Date.UTC(year, month - 1, day + term))
      : dayOfMonth(
          year,
          month + (termUnit === DepositTermUnit.Years ? 12 * term : term),
          day,
        );
  return due.getUTCFullYear() > 9999 ? null : due.toISOString().slice(0, 10);
}

/**
 * What it earns in the whole term, to the nearest cent: simple interest by
 * day, in years of 365 days. The bank can work it out in another way.
 */
export function estimateInterest({
  amount,
  interestRate,
  date,
  dueDate,
}: Pick<TermDeposit, 'amount' | 'interestRate' | 'date' | 'dueDate'>): string {
  const divisor = 10_000n * 365n;
  const days = BigInt(daysBetween(date, dueDate));
  return fromCents(
    (toCents(amount) * toCents(interestRate) * days + divisor / 2n) / divisor,
  );
}

/** What the bank should give back on the due date. */
export const maturityAmount = (
  deposit: Pick<
    TermDeposit,
    'amount' | 'interestRate' | 'date' | 'dueDate' | 'interestPayment'
  >,
): string =>
  deposit.interestPayment === InterestPayment.Monthly
    ? deposit.amount
    : fromCents(toCents(deposit.amount) + toCents(estimateInterest(deposit)));

export function statusOn(
  { withdrawnOn, dueDate }: Pick<TermDeposit, 'withdrawnOn' | 'dueDate'>,
  day: string,
): TermDepositStatus {
  if (withdrawnOn !== null) return TermDepositStatus.Withdrawn;
  return dueDate <= day ? TermDepositStatus.Matured : TermDepositStatus.Active;
}
