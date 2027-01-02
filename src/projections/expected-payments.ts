import type { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { planOf, remainingTable } from '../bank-credits/credit-ledger.js';
import { fromCents, toCents } from '../common/money.js';
import { type CardEvent, cardTotals } from '../credit-cards/card-balance.js';
import { cycleOn } from '../credit-cards/card-cycle.js';
import type { CreditCard } from '../credit-cards/credit-card.entity.js';
import { balanceOn, type LoanSums } from '../loans/loan-ledger.js';
import { installmentDate } from '../loans/loan-schedule.js';
import type { Loan } from '../loans/loan.entity.js';
import { debtOn } from '../pawns/pawn-ledger.js';
import type { PawnPayment } from '../pawns/pawn-payment.entity.js';
import type { Pawn } from '../pawns/pawn.entity.js';
import { firstDayOf, lastDayOf, monthOf } from './months.js';

/** Money, in cents, that should move on a day. */
export interface ExpectedPayment {
  date: string;
  amount: bigint;
}

/** One that pays a debt. What is neither of its parts is interest. */
export interface DebtPayment extends ExpectedPayment {
  /** When it was agreed. Before `date` if it's overdue. */
  dueDate: string;
  principal: bigint;
  /** It comes with the installment, but it doesn't pay the debt. */
  insurance: bigint;
  /** Nothing is owed after it. */
  isLast: boolean;
}

/** What would be paid besides what was agreed, in cents. */
export interface ExtraPayment {
  /** With the first installment of each month. */
  monthly: bigint;
  /** Only with the next installment. */
  once: bigint;
}

export const NO_EXTRA: ExtraPayment = { monthly: 0n, once: 0n };

// In all of them, what is overdue is paid on `day`, which is today. An extra
// payment waits for the next installment that isn't overdue.

export function creditPayments(
  credit: BankCredit,
  day: string,
  until: string,
  { monthly, once }: ExtraPayment = NO_EXTRA,
): DebtPayment[] {
  const agreed = remainingTable(credit, credit, day);
  const extras = agreed
    .filter(({ date }) => date >= day)
    .map(({ date }, index) => ({
      date,
      amount: fromCents(index === 0 ? monthly + once : monthly),
    }))
    // Even one of zero would work out the installment again.
    .filter(({ amount }) => toCents(amount) > 0n);
  const prepayments = [...credit.prepayments, ...extras].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const plan = planOf(credit, prepayments).table;
  return remainingTable(credit, credit, day, plan, extras)
    .map(({ date, payment, principal, insurance }, index, table) => ({
      date: date < day ? day : date,
      dueDate: date,
      amount: payment,
      principal,
      insurance,
      isLast: index === table.length - 1,
    }))
    .filter(({ date }) => date <= until);
}

/** One installment on each of its dates, until nothing is owed. */
export function loanPayments(
  loan: Loan,
  day: string,
  until: string,
  { monthly, once }: ExtraPayment = NO_EXTRA,
): DebtPayment[] {
  const installment = toCents(loan.installmentAmount);
  // The same as `nextPaymentDate`: what went to the principal doesn't count.
  const covered = toCents(loan.paidAmount) - toCents(loan.prepaidPrincipal);
  const payments: DebtPayment[] = [];
  let principal = toCents(loan.remainingPrincipal);
  let sums: LoanSums = {
    addedAmount: loan.addedAmount,
    paidAmount: loan.paidAmount,
    prepaidPrincipal: loan.prepaidPrincipal,
    remainingPrincipal: loan.remainingPrincipal,
    interestAmount: loan.interestAmount,
    settledOn: loan.settledOn,
  };
  let index = Number(covered / installment);
  let due = installment - (covered % installment);
  let lastExtra: string | null = null;
  for (; ; index++, due = installment) {
    const dueDate = installmentDate(
      loan.firstPaymentDate,
      loan.frequency,
      index,
    );
    if (dueDate === null || dueDate > until) break;
    const date = dueDate < day ? day : dueDate;
    const { interest, remaining } = balanceOn(loan, date, sums);
    if (remaining <= 0n) break;
    let extra = 0n;
    if (dueDate >= day && monthOf(dueDate) !== lastExtra) {
      extra = lastExtra === null ? monthly + once : monthly;
      lastExtra = monthOf(dueDate);
    }
    const amount = min(due + extra, remaining);
    // It covers the unpaid interest first.
    const left = min(principal, remaining - amount);
    payments.push({
      date,
      dueDate,
      amount,
      principal: principal - left,
      insurance: 0n,
      isLast: amount === remaining,
    });
    principal = left;
    sums = {
      ...sums,
      paidAmount: fromCents(toCents(sums.paidAmount) + amount),
      interestAmount: fromCents(interest),
      settledOn: date > sums.settledOn ? date : sums.settledOn,
    };
  }
  return payments;
}

/** All that it takes to get the item back on the last day. */
export function pawnPayments(
  pawn: Pawn,
  payments: PawnPayment[],
  until: string,
): DebtPayment[] {
  const debt = debtOn(pawn, payments, pawn.dueDate);
  return debt && pawn.dueDate <= until
    ? [
        {
          date: pawn.dueDate,
          dueDate: pawn.dueDate,
          amount: debt.remaining,
          principal: debt.principal,
          insurance: 0n,
          isLast: true,
        },
      ]
    : [];
}

/**
 * What the cards will change in `loansIn` and `loansOut` of each month, besides
 * what `recorded` already does. The purchases are expenses, so paying them
 * takes nothing: only the debt from before the card was recorded does, and it's
 * paid on its due date. `purchases` are the expected ones.
 */
export function cardPayments(
  cards: CreditCard[],
  recorded: CardEvent[],
  purchases: (ExpectedPayment & { cardId: string })[],
  day: string,
  months: string[],
): { month: string; in: bigint; out: bigint }[] {
  const expected = cards.flatMap((card) => {
    const { id: cardId, initialBalance } = card;
    const bought = purchases
      .filter((purchase) => purchase.cardId === cardId)
      .map(({ date, amount }): CardEvent => ({
        cardId,
        initialBalance,
        date,
        kind: 'expense',
        amount: fromCents(amount),
      }));
    const date = initialDueDate(card, day);
    let owed = toCents(initialBalance);
    for (const event of [...recorded, ...bought]) {
      if (event.cardId !== cardId) continue;
      if (event.kind !== 'expense') owed -= toCents(event.amount);
      else if (event.date <= date) owed += toCents(event.amount);
    }
    if (owed <= 0n) return bought;
    const amount = fromCents(owed);
    const payment: CardEvent = {
      cardId,
      initialBalance,
      date,
      kind: 'payment',
      amount,
    };
    return [...bought, payment];
  });
  const all = [...recorded, ...expected].sort((a, b) =>
    orderOf(a) < orderOf(b) ? -1 : 1,
  );
  return months.map((month) => {
    const until = lastDayOf(month);
    const totalsOf = (events: CardEvent[]) =>
      cardTotals(
        events.filter((event) => event.date <= until),
        firstDayOf(month),
      );
    const before = totalsOf(recorded);
    const after = totalsOf(all);
    return { month, in: after.in - before.in, out: after.out - before.out };
  });
}

/** As `cardTotals()` needs them. */
const orderOf = ({ cardId, date, kind }: CardEvent): string =>
  `${cardId} ${date} ${kind}`;

/** When to pay the statement that has the initial debt, if it isn't over. */
function initialDueDate(card: CreditCard, day: string): string {
  const { lastClosingDate, dueDate, nextDueDate } = cycleOn(card, day);
  const due = card.date <= lastClosingDate ? dueDate : nextDueDate;
  return due < day ? day : due;
}

/** Adds up by month, in cents. */
export function byMonth(payments: ExpectedPayment[]): Map<string, bigint> {
  const sums = new Map<string, bigint>();
  for (const { date, amount } of payments) {
    const month = monthOf(date);
    sums.set(month, (sums.get(month) ?? 0n) + amount);
  }
  return sums;
}

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);
