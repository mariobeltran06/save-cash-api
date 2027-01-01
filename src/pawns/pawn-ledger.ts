import { toCents } from '../common/money.js';
import { LoanFrequency } from '../loans/loan-enums.js';
import { installmentDate } from '../loans/loan-schedule.js';
import type { PawnPayment } from './pawn-payment.entity.js';
import type { Pawn } from './pawn.entity.js';

type Terms = Pick<Pawn, 'amount' | 'interestRate' | 'date'>;
type Payment = Pick<PawnPayment, 'amount' | 'date'>;

/** In cents. */
export interface PawnDebt {
  /** All the interest charged, paid or not. */
  interest: bigint;
  /** What is owed without interest. */
  principal: bigint;
  /** What it takes to get the item back. */
  remaining: bigint;
}

/**
 * What is owed on a day, or on the day of the last payment if it's later.
 * `payments` come by date, without the one that redeemed the item. Each month
 * that starts is charged in full, on the principal owed that day, and a month
 * ends on the day of the pawn. A payment covers the unpaid interest and then
 * the principal. Null if one covers all that was owed: that is redeeming.
 */
export function debtOn(
  { amount, interestRate, date }: Terms,
  payments: Payment[],
  day: string,
): PawnDebt | null {
  // In hundredths of a percent.
  const rate = toCents(interestRate);
  let principal = toCents(amount);
  let unpaid = 0n;
  let interest = 0n;
  let month = 0;

  const chargeUntil = (until: string): void => {
    if (rate === 0n || until < date) return;
    for (; ; month++) {
      // The first month starts with the pawn; the others, the day after this.
      const end = installmentDate(date, LoanFrequency.Monthly, month);
      if (month > 0 && (end === null || end >= until)) return;
      // Half a cent goes up.
      const charge = (2n * principal * rate + 10_000n) / 20_000n;
      interest += charge;
      unpaid += charge;
    }
  };

  for (const payment of payments) {
    chargeUntil(payment.date);
    const cents = toCents(payment.amount);
    if (cents >= principal + unpaid) return null;
    const toInterest = cents < unpaid ? cents : unpaid;
    unpaid -= toInterest;
    principal -= cents - toInterest;
  }
  chargeUntil(day);
  return { interest, principal, remaining: principal + unpaid };
}
