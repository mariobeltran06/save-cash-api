import { toCents } from '../common/money.js';

/** All that happened to a card on a day, by kind. */
export interface CardEvent {
  cardId: string;
  /** What was owed before the first recorded expense. */
  initialBalance: string;
  date: string;
  kind: 'expense' | 'payment' | 'refund';
  amount: string;
}

/** In cents, besides the expenses and incomes. */
export interface CardTotals {
  /** What left the balance before the month. */
  previous: bigint;
  /** What was paid before and only became an expense this month. */
  in: bigint;
  /** What was paid this month and isn't a recorded expense. */
  out: bigint;
}

/**
 * What the payments to the cards take from the balance, so that each dollar
 * counts once. An expense already took its own, so a payment covers first the
 * recorded expenses, then the initial debt, and the rest is in favour of the
 * user. The last two leave the balance on the day of the payment. If a later
 * expense uses what was in favour, that part comes back, because the expense
 * takes it. `events` come by card and date and, on one day, the expenses first.
 */
export function cardTotals(events: CardEvent[], firstDay: string): CardTotals {
  const totals: CardTotals = { previous: 0n, in: 0n, out: 0n };
  /** What went in favour this month, less what was used. */
  let inFavour = 0n;
  let cardId: string | undefined;
  let unpaid = 0n;
  let debt = 0n;
  let prepaid = 0n;
  // It isn't money that was paid: a refund already counts as an income.
  let refunded = 0n;

  for (const event of events) {
    if (event.cardId !== cardId) {
      cardId = event.cardId;
      debt = toCents(event.initialBalance);
      unpaid = prepaid = refunded = 0n;
    }
    let left = toCents(event.amount);
    const take = (available: bigint): bigint => {
      const taken = left < available ? left : available;
      left -= taken;
      return taken;
    };
    let toDebt = 0n;
    let toFavour = 0n;
    switch (event.kind) {
      case 'expense':
        refunded -= take(refunded);
        toFavour = -take(prepaid);
        unpaid += left;
        break;
      case 'payment':
        unpaid -= take(unpaid);
        toDebt = take(debt);
        debt -= toDebt;
        toFavour = left;
        break;
      case 'refund':
        unpaid -= take(unpaid);
        debt -= take(debt);
        refunded += left;
        break;
    }
    prepaid += toFavour;
    if (event.date < firstDay) {
      totals.previous += toDebt + toFavour;
    } else {
      totals.out += toDebt;
      inFavour += toFavour;
    }
  }
  if (inFavour > 0n) totals.out += inFavour;
  else totals.in = -inFavour;
  return totals;
}
