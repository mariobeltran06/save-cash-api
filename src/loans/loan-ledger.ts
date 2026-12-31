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
  | 'addedAmount'
  | 'paidAmount'
  | 'prepaidPrincipal'
  | 'remainingPrincipal'
  | 'interestAmount'
  | 'settledOn'
>;
type Movement = Pick<
  LoanMovement,
  'type' | 'amount' | 'principalAmount' | 'date'
>;

/** A debt this big stops growing, so that no rate can overflow the columns. */
const MAX_BALANCE = 999_999_999_999n;

/**
 * Goes over the life of a loan. `movements` come by date; on the same day, the
 * additions go first. A payment covers the unpaid interest and then the
 * principal, except for its `principalAmount`, which is only for the principal.
 * Null if a payment is more than what was owed that day.
 */
export function settle(loan: Terms, movements: Movement[]): LoanSums | null {
  let balance = toCents(loan.amount);
  let principal = balance;
  let prepaid = 0n;
  let added = 0n;
  let paid = 0n;
  let interest = 0n;
  let settledOn = loan.date;
  for (const { type, amount, principalAmount, date } of movements) {
    const charged = interestBetween(loan, balance, settledOn, date);
    const cents = toCents(amount);
    interest += charged;
    balance += charged;
    settledOn = date;
    if (type === LoanMovementType.Addition) {
      added += cents;
      balance += cents;
      principal += cents;
    } else {
      const direct = toCents(principalAmount);
      const unpaidInterest = balance - principal;
      const rest = cents - direct;
      paid += cents;
      balance -= cents;
      prepaid += direct;
      principal -= direct;
      if (rest > unpaidInterest) principal -= rest - unpaidInterest;
    }
    if (balance < 0n || principal < 0n) return null;
  }
  return {
    addedAmount: fromCents(added),
    paidAmount: fromCents(paid),
    prepaidPrincipal: fromCents(prepaid),
    remainingPrincipal: fromCents(principal),
    interestAmount: fromCents(interest),
    settledOn,
  };
}

/** What a loan amounts to on a day, in cents, after the movements of `sums`. */
export function balanceOn(
  loan: Terms & LoanSums,
  day: string,
  sums: LoanSums = loan,
): { interest: bigint; total: bigint; remaining: bigint } {
  const charged = toCents(sums.interestAmount);
  const borrowed = toCents(loan.amount) + toCents(sums.addedAmount);
  const paid = toCents(sums.paidAmount);
  const interest =
    charged +
    interestBetween(loan, borrowed + charged - paid, sums.settledOn, day);
  const total = borrowed + interest;
  return { interest, total, remaining: total - paid };
}

/** Nothing was owed after the last movement, so there's no later interest. */
export const isPaid = (loan: Terms & LoanSums): boolean =>
  balanceOn(loan, loan.settledOn).remaining === 0n;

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
