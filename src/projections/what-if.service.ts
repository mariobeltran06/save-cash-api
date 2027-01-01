import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { fromCents, toCents, withCents } from '../common/money.js';
import { MAX_PAGE_LIMIT } from '../common/pagination/page-query.dto.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { today } from '../common/today.js';
import { forfeitLapsed } from '../pawns/forfeiture.js';
import { savingsAccountNotFound } from '../savings/savings-errors.js';
import { monthsBetween } from '../savings/savings-growth.js';
import {
  type Debt,
  findDebts,
  monthRow,
  payoffOf,
} from './debts-projection.service.js';
import { DebtType } from './dto/debts-projection.dto.js';
import { valuesById } from './dto/values-by-id.js';
import { WhatIfQueryDto } from './dto/what-if-query.dto.js';
import {
  AmountChangeDto,
  DebtAmountChangeDto,
  WhatIfDto,
  WhatIfMonthDto,
} from './dto/what-if.dto.js';
import type { ExtraPayment } from './expected-payments.js';
import {
  addMonths,
  lastDayOf,
  monthOf,
  monthsFrom,
  pageOfMonths,
} from './months.js';
import { projectBalance } from './projections.service.js';
import { projectSavings } from './wealth-projections.service.js';
import { sum, toWhole } from './wealth.js';

const debtNotFound = (): NotFoundException =>
  new NotFoundException('Debt not found');

const extraPaymentNotAllowed = (): BadRequestException =>
  new BadRequestException('That debt does not take extra payments', {
    errorCode: 'EXTRA_PAYMENT_NOT_ALLOWED',
  });

/** The other projections, without and with some changes that are never stored. */
@Injectable()
export class WhatIfService {
  constructor(private readonly manager: EntityManager) {}

  async compare(
    userId: string,
    query: WhatIfQueryDto,
  ): Promise<PageWithTotals<WhatIfDto>> {
    await forfeitLapsed(this.manager, userId);
    return this.manager.transaction('REPEATABLE READ', (manager) =>
      compare(manager, userId, query, today()),
    );
  }
}

async function compare(
  manager: EntityManager,
  userId: string,
  {
    months: count,
    cardPayments,
    extraSavings,
    extraPayments,
    oneTimePayments,
    ...page
  }: WhatIfQueryDto,
  day: string,
): Promise<PageWithTotals<WhatIfDto>> {
  const all = { months: count, limit: MAX_PAGE_LIMIT };

  const savingsExtras = centsById(extraSavings);
  const savings = await projectSavings(manager, userId, all, day);
  const accounts = savings.data.accounts.filter(({ id }) =>
    savingsExtras.has(id),
  );
  if (accounts.length < savingsExtras.size) throw savingsAccountNotFound();
  const newSavings = await projectSavings(
    manager,
    userId,
    all,
    day,
    savingsExtras,
  );

  const extras = extrasOf(centsById(extraPayments), centsById(oneTimePayments));
  const debts = await findDebts(manager, userId, cardPayments, day);
  checkExtras(extras, debts, valuesById(cardPayments));
  const newDebts = await findDebts(manager, userId, cardPayments, day, extras);

  const balance = await projectBalance(manager, userId, all, day);
  const savedMore = Number(sum([...savingsExtras.values()], (cents) => cents));
  const rowOf = (month: string): WhatIfMonthDto => {
    const end = lastDayOf(month);
    const before = ofMonth(balance, month, (row) => row.balance);
    // The balance has the agreed payments, and no new money for the savings.
    const after =
      before +
      paidFromBalance(debts, end) -
      paidFromBalance(newDebts, end) -
      toWhole(savedMore * monthsBetween(day, end));
    return {
      month,
      balance: changeOf(before, after),
      savings: changeOf(
        ofMonth(savings, month, (row) => row.total),
        ofMonth(newSavings, month, (row) => row.total),
      ),
      debt: changeOf(
        toCents(monthRow(debts, month).remaining),
        toCents(monthRow(newDebts, month).remaining),
      ),
    };
  };

  const current = monthOf(day);
  const last = rowOf(addMonths(current, count));
  const payoff = payoffOf(debts);
  const newPayoff = payoffOf(newDebts);
  const { items, meta } = pageOfMonths(
    monthsFrom(current, count).map(rowOf),
    page,
    'what-if',
  );
  const data: WhatIfDto = {
    finalBalance: last.balance,
    finalSavings: last.savings,
    finalDebt: last.debt,
    debtInterest: debtChangeOf(payoff.interest, newPayoff.interest),
    payoffDate: { without: payoff.payoffDate, with: newPayoff.payoffDate },
    accounts: pairsOf(accounts, newSavings.data.accounts).map(
      ([before, after]) => ({
        id: before.id,
        name: before.name,
        finalBalance: changeOf(
          toCents(before.finalBalance),
          toCents(after.finalBalance),
        ),
        interest: changeOf(toCents(before.interest), toCents(after.interest)),
      }),
    ),
    debts: pairsOf(
      payoff.debts.filter(({ id }) => extras.has(id)),
      newPayoff.debts,
    ).map(([before, after]) => ({
      id: before.id,
      type: before.type,
      name: before.name,
      description: before.description,
      interest: debtChangeOf(before.interest, after.interest),
      total: debtChangeOf(before.total, after.total),
      payoffDate: { without: before.payoffDate, with: after.payoffDate },
    })),
    months: items,
  };
  return new PageWithTotals(data, meta);
}

const centsById = (items: string[]): Map<string, bigint> =>
  new Map(
    [...valuesById(items)].map(([id, amount]) => [
      id,
      toCents(withCents(amount)),
    ]),
  );

const extrasOf = (
  monthly: Map<string, bigint>,
  once: Map<string, bigint>,
): Map<string, ExtraPayment> =>
  new Map(
    [...monthly.keys(), ...once.keys()].map((id) => [
      id,
      { monthly: monthly.get(id) ?? 0n, once: once.get(id) ?? 0n },
    ]),
  );

/** A pawn, and a card that is paid in full, have nothing else to pay. */
function checkExtras(
  extras: Map<string, ExtraPayment>,
  debts: Debt[],
  ownCardPayments: Map<string, string>,
): void {
  const types = new Map(debts.map(({ id, type }) => [id, type]));
  for (const id of extras.keys()) {
    const type = types.get(id);
    if (type === undefined) throw debtNotFound();
    if (
      type === DebtType.Pawn ||
      (type === DebtType.CreditCard && !ownCardPayments.has(id))
    ) {
      throw extraPaymentNotAllowed();
    }
  }
}

/** Until the end of a day, in cents. */
const paidFromBalance = (debts: Debt[], end: string): bigint =>
  sum(
    debts
      .filter(({ affectsBalance }) => affectsBalance)
      .flatMap(({ payments }) => payments)
      .filter(({ date }) => date <= end),
    ({ amount }) => amount,
  );

/** An amount of one month of a projection, in cents. */
const ofMonth = <T extends { month: string }>(
  { data }: PageWithTotals<{ months: T[] }>,
  month: string,
  amountOf: (row: T) => string,
): bigint =>
  sum(
    data.months.filter((row) => row.month === month),
    (row) => toCents(amountOf(row)),
  );

/** Each one with itself after the changes, which can come in another order. */
const pairsOf = <T extends { id: string }>(before: T[], after: T[]): [T, T][] =>
  before.flatMap((one) =>
    after
      .filter(({ id }) => id === one.id)
      .map((other): [T, T] => [one, other]),
  );

const changeOf = (without: bigint, after: bigint): AmountChangeDto => ({
  without: fromCents(without),
  with: fromCents(after),
  difference: fromCents(after - without),
});

const debtChangeOf = (
  without: string | null,
  after: string | null,
): DebtAmountChangeDto => ({
  without,
  with: after,
  difference:
    without === null || after === null
      ? null
      : fromCents(toCents(after) - toCents(without)),
});
