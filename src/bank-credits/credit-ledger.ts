import { fromCents, toCents } from '../common/money.js';
import { LoanFrequency } from '../loans/loan-enums.js';
import { installmentDate } from '../loans/loan-schedule.js';
import type { BankCreditPayment } from './bank-credit-payment.entity.js';
import type { BankCredit } from './bank-credit.entity.js';
import {
  ExtraPaymentEffect,
  TermUnit,
  TAX_OVERDUE_DAYS,
} from './credit-enums.js';

export type CreditTerms = Pick<
  BankCredit,
  | 'amount'
  | 'interestRate'
  | 'lateInterestRate'
  | 'term'
  | 'termUnit'
  | 'installmentAmount'
  | 'insuranceAmount'
  | 'extraPaymentEffect'
  | 'date'
  | 'firstPaymentDate'
> &
  Partial<
    Pick<
      BankCredit,
      | 'hasTaxAmnesty'
      | 'overdueInterestRate'
      | 'overdueAfterDays'
      | 'rateChanges'
    >
  >;
export type CreditSums = Pick<
  BankCredit,
  | 'paidAmount'
  | 'prepayments'
  | 'insurancePaid'
  | 'lateInterestPaid'
  | 'interestAmount'
  | 'remainingPrincipal'
  | 'remainingInterest'
  | 'remainingLateInterest'
  | 'settledOn'
>;
/** The yearly rates of a tax debt from a day on, with 2 decimals. */
export interface RateChange {
  from: string;
  interestRate: string;
  /** From the day after `overdueAfterDays`. */
  overdueInterestRate: string;
}
/** Money that went straight to the principal. */
export interface Prepayment {
  date: string;
  amount: string;
}
type Payment = Pick<
  BankCreditPayment,
  | 'amount'
  | 'principalAmount'
  | 'insuranceAmount'
  | 'lateInterestAmount'
  | 'date'
>;

/** A row of the amortization table, in cents. */
export interface Installment {
  number: number;
  date: string;
  /** The sum of the next four. */
  payment: bigint;
  principal: bigint;
  interest: bigint;
  insurance: bigint;
  lateInterest: bigint;
  /** The principal that is left after it. */
  balance: bigint;
}

const DAY = 86_400_000;
const DAYS_IN_YEAR = 365;
/** A year of interest, in hundredths of a percent. */
const YEAR = BigInt(DAYS_IN_YEAR) * 10_000n;

export const termInMonths = ({
  term,
  termUnit,
}: Pick<CreditTerms, 'term' | 'termUnit'>): number =>
  termUnit === TermUnit.Years ? 12 * term : term;

const dueDate = (credit: CreditTerms, index: number): string | null =>
  installmentDate(credit.firstPaymentDate, LoanFrequency.Monthly, index);

/** The amortization table, as if all was or will be paid on its day. */
export interface Plan {
  table: Installment[];
  /** What is paid every month after the last prepayment, with the insurance. */
  installment: bigint;
}

/**
 * The plan of the contract, changed by the `prepayments`: the money that went
 * straight to the principal. They come by date, and one on the day of an
 * installment goes after it.
 */
export function planOf(
  credit: CreditTerms,
  prepayments: Prepayment[] = [],
): Plan {
  const lowers =
    credit.extraPaymentEffect === ExtraPaymentEffect.LowerInstallment;
  const end =
    lowers && prepayments.length > 0
      ? planOf(credit).table.length
      : termInMonths(credit);
  const insurance = toCents(credit.insuranceAmount);
  const table: Installment[] = [];
  let balance = toCents(credit.amount);
  let unpaidInterest = 0n;
  let last = credit.date;
  let installment =
    credit.installmentAmount === null
      ? levelPayment(credit, balance, last, 0, end) + insurance
      : toCents(credit.installmentAmount);
  let next = 0;
  for (let index = 0; index < end; index++) {
    const date = dueDate(credit, index);
    if (date === null) break;
    for (; next < prepayments.length; next++) {
      const prepayment = prepayments[next];
      if (!prepayment || prepayment.date >= date) break;
      unpaidInterest += interestBetween(credit, balance, last, prepayment.date);
      last = prepayment.date;
      balance = max(0n, balance - toCents(prepayment.amount));
      if (lowers) {
        const owed = balance + unpaidInterest;
        installment = levelPayment(credit, owed, last, index, end) + insurance;
      }
    }
    if (balance + unpaidInterest === 0n) break;

    unpaidInterest += interestBetween(credit, balance, last, date);
    last = date;
    const owed = balance + unpaidInterest + insurance;
    // The last one takes all that is left.
    const payment = index === end - 1 ? owed : min(installment, owed);
    const interest = min(payment - insurance, unpaidInterest);
    const principal = payment - insurance - interest;
    unpaidInterest -= interest;
    balance -= principal;
    table.push({
      number: index + 1,
      date,
      payment,
      principal,
      interest,
      insurance,
      lateInterest: 0n,
      balance,
    });
  }
  return { table, installment };
}

/**
 * The equal payment, without insurance, that ends a debt of `cents` between the
 * installments `from` and `end`. By real days, like the interest. A rate that
 * changes later leaves it as it was, and the last installment takes the
 * difference: otherwise, the ones already paid would fall short.
 */
function levelPayment(
  credit: CreditTerms,
  cents: bigint,
  since: string,
  from: number,
  end: number,
): bigint {
  // Each installment is worth less today the later it comes.
  const agreed = { ...credit, rateChanges: [] };
  let growth = 1;
  let worth = 0;
  let last = since;
  for (let index = from; index < end; index++) {
    const date = dueDate(credit, index);
    if (date === null) break;
    growth *= 1 + Number(rateDays(agreed, last, date)) / Number(YEAR);
    worth += 1 / growth;
    last = date;
  }
  // Up, so that the last one is the smaller one. Not for a floating error.
  return BigInt(Math.ceil(Number(cents) / worth - 1e-4));
}

/**
 * The installments that are left on a day, after the payments of `sums`. The
 * overdue ones count as paid that day. `extras` is money that would go straight
 * to the principal with some of them: it's in their rows, and `plan` must already
 * have it as prepayments.
 */
export function remainingTable(
  credit: CreditTerms,
  sums: CreditSums,
  day: string,
  plan = planOf(credit, sums.prepayments).table,
  extras: Prepayment[] = [],
): Installment[] {
  if (isPaid(sums)) return [];
  const paid = paidToInstallments(sums);
  let lateInterest =
    toCents(sums.remainingLateInterest) +
    lateInterestBetween(credit, plan, sums, day);
  let balance = toCents(sums.remainingPrincipal);
  let unpaidInterest = toCents(sums.remainingInterest);
  let last = sums.settledOn;
  let sum = 0n;
  const table: Installment[] = [];
  for (const { number, date, ...usual } of plan) {
    sum += usual.payment;
    const isLast = number === plan.length;
    if (sum <= paid && !isLast) continue;
    const missing = max(0n, min(sum - paid, usual.payment));
    // The insurance is the first thing that a part of an installment covers.
    const insurance = max(0n, usual.insurance - (usual.payment - missing));

    const paidOn = date < day ? day : date;
    unpaidInterest += interestBetween(credit, balance, last, paidOn);
    if (paidOn > last) last = paidOn;
    const owed = balance + unpaidInterest + insurance + lateInterest;
    const payment = isLast ? owed : min(missing + lateInterest, owed);
    const interest = min(payment - insurance - lateInterest, unpaidInterest);
    const principal = payment - insurance - lateInterest - interest;
    const extra = extras.find((prepayment) => prepayment.date === date);
    const direct = min(balance - principal, toCents(extra?.amount ?? '0.00'));
    unpaidInterest -= interest;
    balance -= principal + direct;
    table.push({
      number,
      date,
      payment: payment + direct,
      principal: principal + direct,
      interest,
      insurance,
      lateInterest,
      balance,
    });
    lateInterest = 0n;
    if (balance + unpaidInterest === 0n) break;
  }
  return table;
}

/**
 * Goes over the life of a credit. `payments` come by date. What isn't insurance
 * or straight to the principal covers the late interest, then the interest and
 * then the principal. Null if a payment is more than what was owed that day.
 */
export function settle(
  credit: CreditTerms,
  payments: Payment[],
): CreditSums | null {
  let plan = planOf(credit).table;
  let sums: CreditSums = {
    paidAmount: '0.00',
    prepayments: [],
    insurancePaid: '0.00',
    lateInterestPaid: '0.00',
    interestAmount: '0.00',
    remainingPrincipal: credit.amount,
    remainingInterest: '0.00',
    remainingLateInterest: '0.00',
    settledOn: credit.date,
  };
  for (const payment of payments) {
    const owed = balanceOn(credit, sums, payment.date, plan);
    const amount = toCents(payment.amount);
    const direct = toCents(payment.principalAmount);
    const insurance = toCents(payment.insuranceAmount);
    let rest = amount - direct - insurance;
    // What the bank really charged goes before what it should be.
    const lateInterest =
      payment.lateInterestAmount === null
        ? owed.lateInterest
        : toCents(payment.lateInterestAmount);
    const toLateInterest = min(rest, lateInterest);
    rest -= toLateInterest;
    const toInterest = min(rest, owed.unpaidInterest);
    rest -= toInterest;
    const principal = toCents(sums.remainingPrincipal) - direct - rest;
    if (principal < 0n) return null;
    sums = {
      paidAmount: add(sums.paidAmount, amount),
      prepayments:
        direct === 0n
          ? sums.prepayments
          : [
              ...sums.prepayments,
              { date: payment.date, amount: payment.principalAmount },
            ],
      insurancePaid: add(sums.insurancePaid, insurance),
      lateInterestPaid: add(sums.lateInterestPaid, toLateInterest),
      interestAmount: fromCents(owed.interest),
      remainingPrincipal: fromCents(principal),
      remainingInterest: fromCents(owed.unpaidInterest - toInterest),
      remainingLateInterest: fromCents(lateInterest - toLateInterest),
      settledOn: payment.date,
    };
    if (direct > 0n) plan = planOf(credit, sums.prepayments).table;
  }
  return sums;
}

/** What is owed on a day, in cents, after the payments of `sums`. */
export function balanceOn(
  credit: CreditTerms,
  sums: CreditSums,
  day: string,
  plan = planOf(credit, sums.prepayments).table,
): {
  /** All that was charged, paid or not. */
  interest: bigint;
  unpaidInterest: bigint;
  lateInterest: bigint;
  remaining: bigint;
} {
  const principal = toCents(sums.remainingPrincipal);
  const charged = interestBetween(credit, principal, sums.settledOn, day);
  const unpaidInterest = toCents(sums.remainingInterest) + charged;
  const lateInterest =
    toCents(sums.remainingLateInterest) +
    lateInterestBetween(credit, plan, sums, day);
  return {
    interest: toCents(sums.interestAmount) + charged,
    unpaidInterest,
    lateInterest,
    remaining: principal + unpaidInterest + lateInterest,
  };
}

/** Nothing was owed after the last payment, so there's no later interest. */
export const isPaid = (
  sums: Pick<
    CreditSums,
    'remainingPrincipal' | 'remainingInterest' | 'remainingLateInterest'
  >,
): boolean =>
  toCents(sums.remainingPrincipal) +
    toCents(sums.remainingInterest) +
    toCents(sums.remainingLateInterest) ===
  0n;

/**
 * Whether the bank takes money straight to the principal that day: the day of
 * the installment or one of `principalPaymentDays`. A month without that day
 * uses its last one.
 */
export function allowsPrincipalOn(
  {
    firstPaymentDate,
    principalPaymentDays,
  }: Pick<BankCredit, 'firstPaymentDate' | 'principalPaymentDays'>,
  date: string,
): boolean {
  const day = Number(date.slice(8));
  const tomorrow = new Date(Date.parse(date) + DAY);
  const isLastDay = tomorrow.getUTCDate() === 1;
  return [Number(firstPaymentDate.slice(8)), ...principalPaymentDays].some(
    (allowed) => allowed === day || (isLastDay && allowed > day),
  );
}

/** What didn't go straight to the principal nor to late interest. */
const paidToInstallments = (sums: CreditSums): bigint =>
  sums.prepayments.reduce(
    (rest, { amount }) => rest - toCents(amount),
    toCents(sums.paidAmount) - toCents(sums.lateInterestPaid),
  );

/**
 * The interest of each day after `after` and until `until`, included, on the
 * principal only: in El Salvador the law forbids interest on interest.
 */
function interestBetween(
  credit: CreditTerms,
  principal: bigint,
  after: string,
  until: string,
): bigint {
  if (until <= after) return 0n;
  return yearly(principal * rateDays(credit, after, until));
}

/**
 * The sum of the yearly rate, in hundredths of a percent, of each day after
 * `after` and until `until`, included. Only a tax debt has more than one rate.
 */
function rateDays(
  {
    date,
    interestRate,
    overdueInterestRate,
    overdueAfterDays = TAX_OVERDUE_DAYS,
    rateChanges = [],
    hasTaxAmnesty,
  }: CreditTerms,
  after: string,
  until: string,
): bigint {
  if (hasTaxAmnesty) return 0n;
  // Every day is a number, counted from the one of the debt.
  const dayOf = (day: string) => daysBetween(date, day);
  const rates = [
    {
      start: -Infinity,
      usual: interestRate,
      overdue: overdueInterestRate ?? interestRate,
    },
    ...rateChanges.map((change) => ({
      start: dayOf(change.from),
      usual: change.interestRate,
      overdue: change.overdueInterestRate,
    })),
  ];
  let sum = 0n;
  for (const [index, { start, usual, overdue }] of rates.entries()) {
    const end = (rates[index + 1]?.start ?? Infinity) - 1;
    const first = Math.max(dayOf(after), start - 1);
    const last = Math.min(dayOf(until), end);
    if (last <= first) continue;
    const overdueDays = Math.min(
      last - first,
      Math.max(0, last - overdueAfterDays),
    );
    sum +=
      toCents(usual) * BigInt(last - first - overdueDays) +
      toCents(overdue) * BigInt(overdueDays);
  }
  return sum;
}

/** The yearly rate of a day, in hundredths of a percent. */
export const rateOn = (credit: CreditTerms, day: string): bigint => {
  const before = new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
  return rateDays(credit, before, day);
};

/**
 * The late interest since the last payment. By law it's only on the overdue
 * principal: the one of each installment that wasn't paid on its day. It comes
 * on top of the usual interest.
 */
function lateInterestBetween(
  { lateInterestRate }: CreditTerms,
  plan: Installment[],
  sums: CreditSums,
  until: string,
): bigint {
  if (toCents(lateInterestRate) === 0n) return 0n;
  const paid = paidToInstallments(sums);
  let principal = toCents(sums.remainingPrincipal);
  let sum = 0n;
  let principalDays = 0n;
  for (const installment of plan) {
    if (installment.date >= until) break;
    sum += installment.payment;
    if (sum <= paid) continue;
    const overdue = min(min(sum - paid, installment.principal), principal);
    principal -= overdue;
    const after =
      installment.date > sums.settledOn ? installment.date : sums.settledOn;
    if (until > after) {
      principalDays += overdue * BigInt(daysBetween(after, until));
    }
  }
  return yearly(principalDays * toCents(lateInterestRate));
}

/** Half a cent goes up. */
const yearly = (principalRateDays: bigint): bigint =>
  (2n * principalRateDays + YEAR) / (2n * YEAR);

const daysBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / DAY;

const add = (amount: string, cents: bigint): string =>
  fromCents(toCents(amount) + cents);

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);
const max = (a: bigint, b: bigint): bigint => (a > b ? a : b);
