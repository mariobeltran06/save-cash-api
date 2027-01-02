import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { isPaid as isCreditPaid } from '../bank-credits/credit-ledger.js';
import { fromCents, toCents, withCents } from '../common/money.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { today } from '../common/today.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import {
  cardNotFound,
  sumCards,
} from '../credit-cards/credit-cards.service.js';
import { LoanDirection } from '../loans/loan-enums.js';
import { isPaid as isLoanPaid } from '../loans/loan-ledger.js';
import { Loan } from '../loans/loan.entity.js';
import { forfeitLapsed } from '../pawns/forfeiture.js';
import { PawnPayment } from '../pawns/pawn-payment.entity.js';
import { PawnStatus } from '../pawns/pawn-status.js';
import { Pawn } from '../pawns/pawn.entity.js';
import { cardPayoff } from './card-payoff.js';
import { DebtsProjectionQueryDto } from './dto/debts-projection-query.dto.js';
import {
  DebtsProjectionDto,
  DebtType,
  ProjectedDebtDto,
  ProjectedDebtsMonthDto,
} from './dto/debts-projection.dto.js';
import { valuesById } from './dto/values-by-id.js';
import {
  creditPayments,
  type DebtPayment,
  type ExtraPayment,
  NO_EXTRA,
  loanPayments,
  pawnPayments,
} from './expected-payments.js';
import {
  addMonths,
  lastDayOf,
  monthOf,
  monthsFrom,
  pageOfMonths,
} from './months.js';
import { sum } from './wealth.js';

/** A debt that takes longer, 50 years, counts as one that never ends. */
const MAX_PAYOFF_MONTHS = 600;
/** The credits and the pawns always end on a day that is known. */
const ALWAYS = '9999-12-31';

export interface Debt extends Pick<
  ProjectedDebtDto,
  'id' | 'type' | 'name' | 'description'
> {
  /** In cents, like the payments. */
  principal: bigint;
  payments: DebtPayment[];
  /** If the payments are in the balance. The purchases of a card already are. */
  affectsBalance: boolean;
}

/** When the user would owe nothing. As the other projections, it only reads. */
@Injectable()
export class DebtsProjectionService {
  constructor(private readonly manager: EntityManager) {}

  async projectDebts(
    userId: string,
    query: DebtsProjectionQueryDto,
  ): Promise<PageWithTotals<DebtsProjectionDto>> {
    await forfeitLapsed(this.manager, userId);
    return this.manager.transaction('REPEATABLE READ', (manager) =>
      projectDebts(manager, userId, query, today()),
    );
  }
}

async function projectDebts(
  manager: EntityManager,
  userId: string,
  { months: count, cardPayments, ...page }: DebtsProjectionQueryDto,
  day: string,
): Promise<PageWithTotals<DebtsProjectionDto>> {
  const debts = await findDebts(manager, userId, cardPayments, day);
  const { items, meta } = pageOfMonths(
    monthsFrom(monthOf(day), count).map((month) => monthRow(debts, month)),
    page,
    'debts',
  );
  return new PageWithTotals({ ...payoffOf(debts), months: items }, meta);
}

/** What the user owes. `extras` go by the id of the debt; a pawn takes none. */
export async function findDebts(
  manager: EntityManager,
  userId: string,
  cardPayments: string[],
  day: string,
  extras = new Map<string, ExtraPayment>(),
): Promise<Debt[]> {
  const until = lastDayOf(addMonths(monthOf(day), MAX_PAYOFF_MONTHS));
  return [
    ...(await findLoans(manager, userId, day, until, extras)),
    ...(await findCredits(manager, userId, day, ALWAYS, extras)),
    ...(await findCards(manager, userId, cardPayments, day, until, extras)),
    ...(await findPawns(manager, userId, ALWAYS)),
  ];
}

/** All the debts until their last payment, and each of them. */
export function payoffOf(debts: Debt[]): Omit<DebtsProjectionDto, 'months'> {
  const details = debts
    .map(detailOf)
    .sort((a, b) => endOf(a).localeCompare(endOf(b)));
  const principal = sum(debts, (debt) => debt.principal);
  const totals = totalsOf(
    principal,
    debts.flatMap(({ payments }) => payments),
  );
  const ends = details.every(({ payoffDate }) => payoffDate !== null);
  return {
    principal: fromCents(principal),
    ...(ends ? totals : UNKNOWN),
    payoffDate: details.at(-1)?.payoffDate ?? null,
    debts: details,
  };
}

/** What the user lent isn't a debt. */
export async function findLoans(
  manager: EntityManager,
  userId: string,
  day: string,
  until: string,
  extras = new Map<string, ExtraPayment>(),
): Promise<Debt[]> {
  const loans = await manager.find(Loan, {
    where: { userId, direction: LoanDirection.Borrowed },
    order: OLDEST_FIRST,
  });
  return loans
    .filter((loan) => !isLoanPaid(loan))
    .map((loan) => ({
      id: loan.id,
      type: DebtType.Loan,
      name:
        loan.email ??
        [loan.firstName, loan.lastName].filter((name) => name).join(' '),
      description: loan.description,
      principal: toCents(loan.remainingPrincipal),
      payments: loanPayments(loan, day, until, extras.get(loan.id)),
      affectsBalance: loan.affectsBalance,
    }));
}

/** Of all kinds: bank credits, extra financings and tax debts. */
export async function findCredits(
  manager: EntityManager,
  userId: string,
  day: string,
  until: string,
  extras = new Map<string, ExtraPayment>(),
): Promise<Debt[]> {
  const credits = await manager.find(BankCredit, {
    where: { userId },
    relations: { bank: true, creditCard: true },
    order: OLDEST_FIRST,
  });
  return credits
    .filter((credit) => !isCreditPaid(credit))
    .map((credit) => ({
      id: credit.id,
      ...lenderOf(credit),
      description: credit.description,
      principal: toCents(credit.remainingPrincipal),
      payments: creditPayments(credit, day, until, extras.get(credit.id)),
      affectsBalance: credit.affectsBalance,
    }));
}

function lenderOf({
  bank,
  creditCard,
}: BankCredit): Pick<Debt, 'type' | 'name'> {
  if (bank) return { type: DebtType.BankCredit, name: bank.name };
  if (creditCard) {
    return { type: DebtType.ExtraFinancing, name: creditCard.name };
  }
  return { type: DebtType.TaxDebt, name: 'Hacienda' };
}

async function findCards(
  manager: EntityManager,
  userId: string,
  cardPayments: string[],
  day: string,
  until: string,
  extras: Map<string, ExtraPayment>,
): Promise<Debt[]> {
  const cards = await manager.find(CreditCard, {
    where: { userId },
    order: OLDEST_FIRST,
  });
  const monthly = valuesById(cardPayments);
  const found = new Set(cards.map(({ id }) => id));
  if ([...monthly.keys()].some((id) => !found.has(id))) throw cardNotFound();

  const sums = await sumCards(manager, cards, day);
  const owed = new Map(
    [...sums].filter(([, { balance }]) => toCents(balance) > 0n),
  );
  return cards.flatMap((card) => {
    const ofCard = owed.get(card.id);
    if (!ofCard) return [];
    const amount = monthly.get(card.id);
    const extra = extras.get(card.id) ?? NO_EXTRA;
    return {
      id: card.id,
      type: DebtType.CreditCard,
      name: card.name,
      description: null,
      principal: toCents(ofCard.balance),
      payments: cardPayoff(
        card,
        ofCard,
        amount === undefined
          ? null
          : toCents(withCents(amount)) + extra.monthly,
        day,
        until,
        extra.once,
      ),
      affectsBalance: false,
    };
  });
}

export async function findPawns(
  manager: EntityManager,
  userId: string,
  until: string,
): Promise<Debt[]> {
  const active = { userId, status: PawnStatus.Active };
  const pawns = await manager.find(Pawn, {
    where: active,
    order: OLDEST_FIRST,
  });
  const paid = await manager.find(PawnPayment, {
    where: { pawn: active },
    order: OLDEST_FIRST,
  });
  return pawns.map((pawn) => {
    const payments = pawnPayments(
      pawn,
      paid.filter(({ pawnId }) => pawnId === pawn.id),
      until,
    );
    return {
      id: pawn.id,
      type: DebtType.Pawn,
      name: pawn.item,
      description: pawn.description,
      principal: sum(payments, ({ principal }) => principal),
      payments,
      affectsBalance: pawn.affectsBalance,
    };
  });
}

function detailOf(one: Debt): ProjectedDebtDto {
  const { id, type, name, description, principal, payments } = one;
  const last = payments.at(-1);
  const debt = { id, type, name, description };
  const owed = { ...debt, principal: fromCents(principal) };
  return last?.isLast
    ? {
        ...owed,
        ...totalsOf(principal, payments),
        paymentsLeft: payments.length,
        payoffDate: last.date,
      }
    : { ...owed, ...UNKNOWN, paymentsLeft: null, payoffDate: null };
}

/** What a debt that ends takes, in all. */
function totalsOf(principal: bigint, payments: DebtPayment[]) {
  const total = sum(payments, ({ amount }) => amount);
  const insurance = sum(payments, (payment) => payment.insurance);
  return {
    interest: fromCents(total - principal - insurance),
    insurance: fromCents(insurance),
    total: fromCents(total),
  };
}

const UNKNOWN = { interest: null, insurance: null, total: null };

export function monthRow(debts: Debt[], month: string): ProjectedDebtsMonthDto {
  const end = lastDayOf(month);
  const payments = debts.flatMap((debt) => debt.payments);
  const ofMonth = payments.filter(({ date }) => monthOf(date) === month);
  const paid = sum(ofMonth, ({ amount }) => amount);
  const principal = sum(ofMonth, (payment) => payment.principal);
  const insurance = sum(ofMonth, (payment) => payment.insurance);
  const paidUntil = payments.filter(({ date }) => date <= end);
  return {
    month,
    paid: fromCents(paid),
    principal: fromCents(principal),
    interest: fromCents(paid - principal - insurance),
    insurance: fromCents(insurance),
    remaining: fromCents(
      sum(debts, (debt) => debt.principal) -
        sum(paidUntil, (payment) => payment.principal),
    ),
    debtsLeft: debts.length - paidUntil.filter(({ isLast }) => isLast).length,
  };
}

/** The ones that never end go last. */
const endOf = ({ payoffDate }: ProjectedDebtDto): string =>
  payoffDate ?? ALWAYS;

const OLDEST_FIRST = { date: 'ASC', id: 'ASC' } as const;
