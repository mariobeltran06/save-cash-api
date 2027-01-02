import { fromCents, toCents } from '../common/money.js';
import { cycleOn } from '../credit-cards/card-cycle.js';
import { type CardSums, statementOf } from '../credit-cards/card-statement.js';
import type { CreditCard } from '../credit-cards/credit-card.entity.js';

/** What a card asks for on one of its due dates. */
export interface CardDue {
  date: string;
  /** In cents. */
  amount: bigint;
  /** What is left of the minimum. Null if it isn't known. */
  minimumAmount: string | null;
  /** Its statement is still open, so new purchases change it. */
  isEstimated: boolean;
}

/**
 * What a card that owes something asks for: the last statement and the open one,
 * as far as it goes, with what it says today: the interest isn't owed until the bank charges it. Once the
 * minimum was paid, what is left after the due date waits for the next one.
 */
export function cardDues(
  card: CreditCard,
  sums: CardSums,
  day: string,
): CardDue[] {
  const cycle = cycleOn(card, day);
  const { remainingAmount, remainingMinimum, isOverdue } = statementOf(
    card,
    sums,
    cycle,
    day,
  );
  const balance = toCents(sums.balance);
  const remaining = toCents(remainingAmount);
  const isDue = isOverdue || cycle.dueDate >= day;
  // A refund after the closing isn't in `remainingAmount`.
  const billed = !isDue ? 0n : remaining < balance ? remaining : balance;
  return [
    {
      date: cycle.dueDate,
      amount: billed,
      minimumAmount: atMost(remainingMinimum, billed),
      isEstimated: false,
    },
    {
      date: cycle.nextDueDate,
      amount: balance - billed,
      minimumAmount: null,
      isEstimated: true,
    },
  ].filter(({ amount }) => amount > 0n);
}

const atMost = (amount: string | null, limit: bigint): string | null =>
  amount !== null && toCents(amount) > limit ? fromCents(limit) : amount;
