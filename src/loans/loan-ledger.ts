import { fromCents, toCents } from '../common/money.js';
import {
  InterestPeriod,
  LoanFrequency,
  LoanMovementType,
} from './loan-enums.js';
import { installmentDate } from './loan-schedule.js';
import type { LoanMovement } from './loan-movement.entity.js';
import type { Loan } from './loan.entity.js';

type Terms = Pick<Loan, 'amount' | 'interestRate' | 'interestPeriod' | 'date'>;
export type LoanSums = Pick<
  Loan,
  'addedAmount' | 'paidAmount' | 'interestAmount' | 'settledOn'
>;
type Movement = Pick<LoanMovement, 'type' | 'amount' | 'date'>;

/** A debt this big stops growing, so that no rate can overflow the columns. */
const MAX_BALANCE = 999_999_999_999n;

/**
 * Goes over the life of a loan. `movements` come by date; on the same day, the
 * additions go first. Null if a payment is more than what was owed that day.
 */
export function settle(loan: Terms, movements: Movement[]): LoanSums | null {
  let balance = toCents(loan.amount);
  let added = 0n;
  let paid = 0n;
  let interest = 0n;
  let settledOn = loan.date;
  for (const { type, amount, date } of movements) {
    const charged = interestBetween(loan, balance, settledOn, date);
    const cents = toCents(amount);
    interest += charged;
    balance += charged;
    settledOn = date;
    if (type === LoanMovementType.Addition) {
      added += cents;
      balance += cents;
    } else {
      paid += cents;
      balance -= cents;
    }
    if (balance < 0n) return null;
  }
  return {
    addedAmount: fromCents(added),
    paidAmount: fromCents(paid),
    interestAmount: fromCents(interest),
    settledOn,
  };
}

/** What a loan amounts to on a day, in cents, after its last movement. */
export function balanceOn(
  loan: Terms & LoanSums,
  day: string,
): { interest: bigint; total: bigint; remaining: bigint } {
  const charged = toCents(loan.interestAmount);
  const borrowed = toCents(loan.amount) + toCents(loan.addedAmount);
  const paid = toCents(loan.paidAmount);
  const interest =
    charged +
    interestBetween(loan, borrowed + charged - paid, loan.settledOn, day);
  const total = borrowed + interest;
  return { interest, total, remaining: total - paid };
}

/**
 * The interest charged after the day `after` and until `until`, included, on a
 * debt that has no movements in between. It's charged every month, on the day
 * of the loan, on all that is owed, unpaid interest included. A yearly rate is
 * charged in twelfths.
 */
function interestBetween(
  { date, interestRate, interestPeriod }: Terms,
  balance: bigint,
  after: string,
  until: string,
): bigint {
  // In hundredths of a percent.
  const rate = toCents(interestRate);
  const divisor = interestPeriod === InterestPeriod.Yearly ? 120_000n : 10_000n;
  if (rate === 0n) return 0n;

  let owed = balance;
  for (let month = Math.max(1, monthsBetween(date, after)); ; month++) {
    if (owed === 0n || owed >= MAX_BALANCE) break;
    const day = installmentDate(date, LoanFrequency.Monthly, month);
    if (day === null || day > until) break;
    // Half a cent goes up.
    if (day > after) owed += (2n * owed * rate + divisor) / (2n * divisor);
  }
  return owed - balance;
}

const monthsBetween = (from: string, to: string): number =>
  12 * (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));
