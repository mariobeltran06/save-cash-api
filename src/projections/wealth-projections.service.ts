import { Injectable } from '@nestjs/common';
import { EntityManager, In, IsNull, LessThanOrEqual } from 'typeorm';
import { fromCents, toCents, withCents } from '../common/money.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { today } from '../common/today.js';
import { InvestmentMovement } from '../investments/investment-movement.entity.js';
import { Investment } from '../investments/investment.entity.js';
import { investmentNotFound } from '../investments/investments.service.js';
import { SavingsAccount } from '../savings/savings-account.entity.js';
import { AccountType, SavingsAccountStatus } from '../savings/savings-enums.js';
import { monthlyPace } from '../savings/savings-growth.js';
import { findRecentlySaved, SIGNED } from '../savings/savings-ledger.js';
import { TermDeposit } from '../term-deposits/term-deposit.entity.js';
import { InvestmentsProjectionQueryDto } from './dto/investments-projection-query.dto.js';
import { InvestmentsProjectionDto } from './dto/investments-projection.dto.js';
import { ProjectionQueryDto } from './dto/projection-query.dto.js';
import {
  ProjectedSavingsDto,
  SavingsProjectionDto,
} from './dto/savings-projection.dto.js';
import {
  addMonths,
  lastDayOf,
  monthOf,
  monthsFrom,
  pageOfMonths,
} from './months.js';
import {
  depositOn,
  investmentNow,
  projectAccount,
  projectInvestments,
  returnsOf,
  toWhole,
} from './wealth.js';

/** What the user would have put aside. As the balance, it only reads. */
@Injectable()
export class WealthProjectionsService {
  constructor(private readonly manager: EntityManager) {}

  /** From one snapshot, so that moving money can't make it count twice. */
  projectSavings(
    userId: string,
    query: ProjectionQueryDto,
  ): Promise<PageWithTotals<SavingsProjectionDto>> {
    return this.manager.transaction('REPEATABLE READ', (manager) =>
      projectSavings(manager, userId, query, today()),
    );
  }

  projectInvestments(
    userId: string,
    query: InvestmentsProjectionQueryDto,
  ): Promise<PageWithTotals<InvestmentsProjectionDto>> {
    return this.manager.transaction('REPEATABLE READ', (manager) =>
      projectAllInvestments(manager, userId, query, today()),
    );
  }
}

async function projectSavings(
  manager: EntityManager,
  userId: string,
  { months: count, ...page }: ProjectionQueryDto,
  day: string,
): Promise<PageWithTotals<SavingsProjectionDto>> {
  const months = monthsFrom(monthOf(day), count);
  const accounts = await manager.findBy(SavingsAccount, {
    userId,
    type: AccountType.Savings,
    status: SavingsAccountStatus.Active,
  });
  const ids = accounts.map(({ id }) => id);
  const balances = await findBalances(manager, ids, day);
  const recentlySaved = await findRecentlySaved(manager, ids, day);
  const moneyOf = (account: SavingsAccount) => ({
    account,
    balance: balances.get(account.id) ?? '0.00',
    recentlySaved: recentlySaved.get(account.id) ?? '0.00',
  });
  const projected = accounts.map((account) =>
    projectAccount(moneyOf(account), day, months),
  );
  const deposits = await manager.findBy(TermDeposit, {
    userId,
    withdrawnOn: IsNull(),
    date: LessThanOrEqual(day),
  });

  const deposited = sum(deposits, (deposit) => depositOn(deposit, day));
  const current =
    deposited + sum(accounts, (account) => toCents(moneyOf(account).balance));
  const rows = months.map((month, index): ProjectedSavingsDto => {
    const inAccounts = sum(projected, (of) => of[index]?.balance ?? 0n);
    const inDeposits = sum(deposits, (one) => depositOn(one, lastDayOf(month)));
    const interest =
      sum(projected, (of) => of[index]?.interest ?? 0n) +
      inDeposits -
      deposited;
    const total = inAccounts + inDeposits;
    return {
      month,
      savingsAccounts: fromCents(inAccounts),
      termDeposits: fromCents(inDeposits),
      saved: fromCents(total - current - interest),
      interest: fromCents(interest),
      total: fromCents(total),
    };
  });
  const pace = accounts.reduce(
    (total, account) =>
      total + monthlyPace(moneyOf(account).recentlySaved, account.date, day),
    0,
  );

  const { items, meta } = pageOfMonths(rows, page, 'savings');
  const data = {
    currentTotal: fromCents(current),
    finalTotal: rows.at(-1)?.total ?? fromCents(current),
    monthlySaving: fromCents(toWhole(pace)),
    months: items,
  };
  return new PageWithTotals(data, meta);
}

async function projectAllInvestments(
  manager: EntityManager,
  userId: string,
  {
    months: count,
    annualReturn,
    margin,
    investmentId,
    ...page
  }: InvestmentsProjectionQueryDto,
  day: string,
): Promise<PageWithTotals<InvestmentsProjectionDto>> {
  const investments = await manager.findBy(Investment, {
    userId,
    ...(investmentId && { id: investmentId }),
  });
  if (investmentId && investments.length === 0) throw investmentNotFound();
  const movements = await manager.find(InvestmentMovement, {
    where: { investmentId: In(investments.map(({ id }) => id)) },
    order: { date: 'ASC', id: 'ASC' },
  });
  // They all have the same return, so together they grow as only one.
  const now = investments
    .map((investment) =>
      investmentNow(
        investment,
        movements.filter((one) => one.investmentId === investment.id),
        day,
      ),
    )
    .reduce(
      (all, one) => ({
        value: all.value + one.value,
        pace: all.pace + one.pace,
      }),
      { value: 0n, pace: 0 },
    );
  const returns = returnsOf(
    toCents(withCents(annualReturn)),
    toCents(withCents(margin)),
  );
  const current = monthOf(day);
  const rowOf = (month: string) => projectInvestments(now, returns, day, month);
  const rows = monthsFrom(current, count).map(rowOf);

  const { items, meta } = pageOfMonths(rows, page, 'investments');
  const data = {
    currentValue: fromCents(now.value),
    monthlyContribution: fromCents(toWhole(now.pace)),
    annualReturns: {
      low: fromCents(returns.low),
      expected: fromCents(returns.expected),
      high: fromCents(returns.high),
    },
    final: rowOf(addMonths(current, count)),
    months: items,
  };
  return new PageWithTotals(data, meta);
}

/** What each account has at the end of `day`, by its id. */
async function findBalances(
  manager: EntityManager,
  ids: string[],
  day: string,
): Promise<Map<string, string>> {
  const rows = await manager.query<{ id: string; balance: string }[]>(
    `SELECT "id", "initial_balance" + (
              SELECT COALESCE(SUM(${SIGNED}), 0.00) FROM "savings_movements"
              WHERE "account_id" = "account"."id" AND "date" <= $2::date
            ) AS "balance"
     FROM "savings_accounts" "account"
     WHERE "id" = ANY($1::uuid[])`,
    [ids, day],
  );
  return new Map(rows.map(({ id, balance }) => [id, balance]));
}

const sum = <T>(items: T[], amountOf: (item: T) => bigint): bigint =>
  items.reduce((total, item) => total + amountOf(item), 0n);
