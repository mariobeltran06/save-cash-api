import { fromCents, toCents } from '../common/money.js';
import type { CardCycle } from './card-cycle.js';
import type { CreditCard } from './credit-card.entity.js';

/** What `CreditCardsService` sums for each card. A negative one is in favour. */
export interface CardSums {
  /** What is owed today. */
  balance: string;
  /** What was owed when the last statement closed. */
  statementBalance: string;
  /** What was paid since then, until today. */
  paidSince: string;
  /** What is left of each reward. They aren't part of what is owed. */
  cashback: string;
  points: string;
  miles: string;
}

export interface Statement {
  amount: string;
  paidAmount: string;
  remainingAmount: string;
  remainingMinimum: string | null;
  isOverdue: boolean;
}

/** What is left to pay of the last statement on a day. */
export function statementOf(
  { minimumPaymentRate }: Pick<CreditCard, 'minimumPaymentRate'>,
  {
    statementBalance,
    paidSince,
  }: Pick<CardSums, 'statementBalance' | 'paidSince'>,
  { dueDate }: Pick<CardCycle, 'dueDate'>,
  day: string,
): Statement {
  const amount = max(0n, toCents(statementBalance));
  const paid = toCents(paidSince);
  const remaining = max(0n, amount - paid);
  const minimum =
    minimumPaymentRate === null
      ? null
      : // Up, so that it's never less than the percentage.
        max(
          0n,
          (amount * toCents(minimumPaymentRate) + 9_999n) / 10_000n - paid,
        );
  return {
    amount: fromCents(amount),
    paidAmount: paidSince,
    remainingAmount: fromCents(remaining),
    remainingMinimum: minimum === null ? null : fromCents(minimum),
    isOverdue: dueDate < day && (minimum ?? remaining) > 0n,
  };
}

/** What the bank may charge if nothing else is paid. Nobody owes it yet. */
export interface EstimatedCharges {
  interest: string;
  lateInterest: string;
  overdraft: string;
}

/**
 * By day, in years of 365. The interest and the late interest only start once
 * the due date is over: the first counts since the closing, and the second,
 * since the due date and on what had to be paid.
 */
export function estimateCharges(
  card: Pick<
    CreditCard,
    | 'creditLimit'
    | 'interestRate'
    | 'lateInterestRate'
    | 'overdraftRate'
    | 'overdraftAmount'
  >,
  { remainingAmount, remainingMinimum }: Statement,
  balance: string,
  { lastClosingDate, dueDate }: CardCycle,
  day: string,
): EstimatedCharges {
  const isPastDue = dueDate < day;
  const daily = (amount: string, rate: string | null, since: string): bigint =>
    isPastDue && rate !== null
      ? divide(
          toCents(amount) * toCents(rate) * daysBetween(since, day),
          365n * 10_000n,
        )
      : 0n;
  const excess = max(0n, toCents(balance) - toCents(card.creditLimit));
  const overdraft =
    card.overdraftRate === null
      ? toCents(card.overdraftAmount ?? '0.00')
      : divide(excess * toCents(card.overdraftRate), 10_000n);
  return {
    interest: fromCents(
      daily(remainingAmount, card.interestRate, lastClosingDate),
    ),
    lateInterest: fromCents(
      daily(
        remainingMinimum ?? remainingAmount,
        card.lateInterestRate,
        dueDate,
      ),
    ),
    overdraft: fromCents(excess > 0n ? overdraft : 0n),
  };
}

/** The part of the limit that can still be used. */
export const availableCredit = (limit: string, balance: string): string =>
  fromCents(max(0n, toCents(limit) - toCents(balance)));

/** Rounded to the nearest cent. */
const divide = (a: bigint, b: bigint): bigint => (a + b / 2n) / b;

const daysBetween = (from: string, to: string): bigint =>
  BigInt((Date.parse(to) - Date.parse(from)) / 86_400_000);

const max = (a: bigint, b: bigint): bigint => (a > b ? a : b);
