import { fromCents, toCents } from '../common/money.js';
import { InterestPeriod } from '../loans/loan-enums.js';
import type { SavingsAccount } from './savings-account.entity.js';

/**
 * What a month pays on that balance, to the nearest cent, or null with no rate.
 * The yearly rates go in twelfths. The bank can work it out in another way.
 */
export function estimateMonthlyInterest(
  {
    interestRate,
    interestPeriod,
  }: Pick<SavingsAccount, 'interestRate' | 'interestPeriod'>,
  balance: string,
): string | null {
  if (interestRate === null) return null;
  const divisor = interestPeriod === InterestPeriod.Yearly ? 120_000n : 10_000n;
  return fromCents(
    (toCents(balance) * toCents(interestRate) + divisor / 2n) / divisor,
  );
}
