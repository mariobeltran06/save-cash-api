import { fromCents, toCents } from '../common/money.js';

export enum BudgetStatus {
  OnTrack = 'on_track',
  NearLimit = 'near_limit',
  Exceeded = 'exceeded',
}

/** From this percentage of the limit on, the user should slow down. */
const NEAR_LIMIT = 80;

export interface BudgetProgress {
  amount: string;
  spent: string;
  remaining: string;
  usedPercentage: number;
  status: BudgetStatus;
}

export function progressOf(amount: string, spent: string): BudgetProgress {
  const limit = toCents(amount);
  const used = toCents(spent);
  // Without decimals and never rounded up: 100 means that nothing is left.
  const usedPercentage = Number((used * 100n) / limit);
  let status = BudgetStatus.OnTrack;
  if (used > limit) status = BudgetStatus.Exceeded;
  else if (usedPercentage >= NEAR_LIMIT) status = BudgetStatus.NearLimit;

  return {
    amount,
    spent: fromCents(used),
    remaining: fromCents(limit - used),
    usedPercentage,
    status,
  };
}
