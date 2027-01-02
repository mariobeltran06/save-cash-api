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
import {
  AnnualReturnsDto,
  InvestmentsProjectionDto,
  ProjectedInvestmentDto,
} from './dto/investments-projection.dto.js';
import { ProjectionQueryDto } from './dto/projection-query.dto.js';
import {
  ProjectedAccountDto,
  ProjectedDepositDto,
  ProjectedSavingsDto,
  SavingsProjectionDto,
} from './dto/savings-projection.dto.js';
import { valuesById } from './dto/values-by-id.js';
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
  type ProjectedMoney,
  addInvestments,
  projectInvestments,
  type Returns,
  returnsOf,
  sum,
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

/** `extras` is what would be put in each account every month, in cents. */
export async function projectSavings(
  manager: EntityManager,
  userId: string,
  { months: count, ...page }: ProjectionQueryDto,
  day: string,
  extras = new Map<string, bigint>(),
): Promise<PageWithTotals<SavingsProjectionDto>> {
  const months = monthsFrom(monthOf(day), count);
  const accounts = await manager.find(SavingsAccount, {
    where: {
      userId,
      type: AccountType.Savings,
      status: SavingsAccountStatus.Active,
    },
    relations: { bank: true },
    order: OLDEST_FIRST,
  });
  const ids = accounts.map(({ id }) => id);
  const balances = await findBalances(manager, ids, day);
  const recentlySaved = await findRecentlySaved(manager, ids, day);
  const moneyOf = (account: SavingsAccount) => ({
    account,
    // Always there: both queries read the same snapshot.
    balance: String(balances.get(account.id)),
    recentlySaved: recentlySaved.get(account.id) ?? '0.00',
    extra: extras.get(account.id),
  });
  const projected = accounts.map((account) =>
    projectAccount(moneyOf(account), day, months),
  );
  const deposits = await manager.find(TermDeposit, {
    where: { userId, withdrawnOn: IsNull(), date: LessThanOrEqual(day) },
    relations: { bank: true },
    order: OLDEST_FIRST,
  });

  const deposited = sum(deposits, (deposit) => depositOn(deposit, day));
  const current =
    deposited + sum(accounts, (account) => toCents(moneyOf(account).balance));
  const rows = months.map((month, index): ProjectedSavingsDto => {
    const { balance: inAccounts, interest: earned } = totalAt(projected, index);
    const inDeposits = sum(deposits, (one) => depositOn(one, lastDayOf(month)));
    const interest = earned + inDeposits - deposited;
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
  const accountDetails = accounts.map((account, index): ProjectedAccountDto => {
    const { balance, recentlySaved: saved } = moneyOf(account);
    const now = toCents(balance);
    const final = totalAt(projected.slice(index, index + 1), count);
    return {
      id: account.id,
      name: account.name,
      bank: { id: account.bank.id, name: account.bank.name },
      currentBalance: balance,
      monthlySaving: fromCents(toWhole(monthlyPace(saved, account.date, day))),
      saved: fromCents(final.balance - now - final.interest),
      interest: fromCents(final.interest),
      finalBalance: fromCents(final.balance),
    };
  });
  const end = lastDayOf(addMonths(monthOf(day), count));
  const depositDetails = deposits.map((deposit): ProjectedDepositDto => {
    const now = depositOn(deposit, day);
    const final = depositOn(deposit, end);
    return {
      id: deposit.id,
      bank: { id: deposit.bank.id, name: deposit.bank.name },
      dueDate: deposit.dueDate,
      currentAmount: fromCents(now),
      interest: fromCents(final - now),
      finalAmount: fromCents(final),
    };
  });

  const { items, meta } = pageOfMonths(rows, page, 'savings');
  const data = {
    currentTotal: fromCents(current),
    finalTotal: fromCents(sum(rows.slice(-1), ({ total }) => toCents(total))),
    // Of the rounded ones, so that the detail adds up to it.
    monthlySaving: fromCents(
      sum(accountDetails, (account) => toCents(account.monthlySaving)),
    ),
    accounts: accountDetails,
    deposits: depositDetails,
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
    returns: ownReturns,
    investmentId,
    ...page
  }: InvestmentsProjectionQueryDto,
  day: string,
): Promise<PageWithTotals<InvestmentsProjectionDto>> {
  const investments = await manager.find(Investment, {
    where: { userId, ...(investmentId && { id: investmentId }) },
    order: OLDEST_FIRST,
  });
  const own = valuesById(ownReturns);
  const found = new Set(investments.map(({ id }) => id));
  const asked = investmentId ? [investmentId, ...own.keys()] : [...own.keys()];
  if (asked.some((id) => !found.has(id.toLowerCase()))) {
    throw investmentNotFound();
  }
  const movements = await manager.find(InvestmentMovement, {
    where: { investmentId: In(investments.map(({ id }) => id)) },
    order: { date: 'ASC', id: 'ASC' },
  });
  const current = monthOf(day);
  const lastMonth = addMonths(current, count);
  const casesOf = (expected: string) =>
    returnsOf(toCents(withCents(expected)), toCents(withCents(margin)));
  const projected = investments
    .map((investment) => ({
      investment,
      returns: casesOf(own.get(investment.id) ?? annualReturn),
      now: investmentNow(
        investment,
        movements.filter((one) => one.investmentId === investment.id),
        day,
      ),
    }))
    // The closed ones have nothing left.
    .filter(({ now }) => now.value > 0n);
  const rowOf = (month: string) =>
    addInvestments(
      month,
      projected.map(({ now, returns }) =>
        projectInvestments(now, returns, day, month),
      ),
    );

  const { items, meta } = pageOfMonths(
    monthsFrom(current, count).map(rowOf),
    page,
    'investments',
  );
  const details = projected.map(
    ({ investment, returns, now }): ProjectedInvestmentDto => ({
      id: investment.id,
      name: investment.name,
      currentValue: fromCents(now.value),
      monthlyContribution: fromCents(toWhole(now.pace)),
      annualReturns: toResponse(returns),
      final: projectInvestments(now, returns, day, lastMonth),
    }),
  );
  const data = {
    currentValue: fromCents(sum(projected, ({ now }) => now.value)),
    monthlyContribution: fromCents(
      sum(details, (one) => toCents(one.monthlyContribution)),
    ),
    annualReturns: toResponse(casesOf(annualReturn)),
    final: rowOf(lastMonth),
    investments: details,
    months: items,
  };
  return new PageWithTotals(data, meta);
}

/** What all the accounts have at the end of one of their months. */
function totalAt(projected: ProjectedMoney[][], index: number): ProjectedMoney {
  const ofMonth = projected.flatMap((of) => of.slice(index, index + 1));
  return {
    balance: sum(ofMonth, ({ balance }) => balance),
    interest: sum(ofMonth, ({ interest }) => interest),
  };
}

const OLDEST_FIRST = { date: 'ASC', id: 'ASC' } as const;

const toResponse = ({ low, expected, high }: Returns): AnnualReturnsDto => ({
  low: fromCents(low),
  expected: fromCents(expected),
  high: fromCents(high),
});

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
