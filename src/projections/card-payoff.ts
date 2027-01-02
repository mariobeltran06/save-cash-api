import { toCents } from '../common/money.js';
import { cycleOn } from '../credit-cards/card-cycle.js';
import {
  type CardSums,
  estimateCharges,
  statementOf,
} from '../credit-cards/card-statement.js';
import type { CreditCard } from '../credit-cards/credit-card.entity.js';
import { dayOfMonth } from '../loans/loan-schedule.js';
import type { DebtPayment } from './expected-payments.js';

/**
 * Pays what a card owes today, which isn't zero, without buying more. With no `monthly`, each
 * statement is paid in full on its due date, so it has no interest. With one,
 * that is what is paid each month. What a statement has left then pays interest
 * since it closed, by day and only on the principal, as in `estimateCharges()`.
 * `once` comes on top of the first payments, until all of it is used.
 */
export function cardPayoff(
  card: CreditCard,
  sums: CardSums,
  monthly: bigint | null,
  day: string,
  until: string,
  once = 0n,
): DebtPayment[] {
  const cycle = cycleOn(card, day);
  const statement = statementOf(card, sums, cycle, day);
  const isPastDue = cycle.dueDate < day;
  const balance = toCents(sums.balance);
  // A refund after the closing isn't in `remainingAmount`.
  const billed = min(toCents(statement.remainingAmount), balance);

  const payments: DebtPayment[] = [];
  let unbilled = balance;
  /** What already pays interest, since `since`. */
  let carried = 0n;
  let since = cycle.lastClosingDate;
  let interest = 0n;
  let extra = once;
  /** `fresh` only pays interest, since `closing`, if it isn't paid in full. */
  const pay = (
    date: string,
    fresh = 0n,
    closing = date,
    dueDate = date,
  ): void => {
    unbilled -= fresh;
    interest += interestOf(card, carried, since, date);
    since = date;
    const owed = carried + fresh + interest;
    if (owed === 0n) return;
    const offered = (monthly ?? owed) + extra;
    const amount = min(offered, owed);
    extra = min(extra, offered - amount);
    if (amount < owed) interest += interestOf(card, fresh, closing, date);
    const toInterest = min(amount, interest);
    interest -= toInterest;
    carried += fresh - (amount - toInterest);
    payments.push({
      date,
      dueDate,
      amount,
      principal: amount - toInterest,
      insurance: 0n,
      isLast: carried + interest + unbilled === 0n,
    });
  };

  if (isPastDue) {
    carried = billed;
    unbilled -= billed;
    const charges = estimateCharges(card, statement, sums.balance, cycle, day);
    interest = toCents(charges.lateInterest);
    // If the minimum was paid, the rest can wait for the next due date.
    if (statement.isOverdue) pay(day, 0n, day, cycle.dueDate);
  } else {
    pay(cycle.dueDate, billed, cycle.lastClosingDate);
  }
  pay(cycle.nextDueDate, unbilled, cycle.nextClosingDate);
  const [year = 0, month = 0] = cycle.nextDueDate.split('-').map(Number);
  for (let index = 1; carried + interest > 0n; index++) {
    const date = dayOfMonth(year, month + index, card.paymentDay)
      .toISOString()
      .slice(0, 10);
    if (date > until) break;
    pay(date);
  }
  return payments;
}

/** A yearly rate, by day. Half a cent goes up. */
function interestOf(
  { interestRate }: CreditCard,
  cents: bigint,
  after: string,
  until: string,
): bigint {
  const days = BigInt((Date.parse(until) - Date.parse(after)) / 86_400_000);
  const year = 365n * 10_000n;
  return (2n * cents * toCents(interestRate) * days + year) / (2n * year);
}

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);
