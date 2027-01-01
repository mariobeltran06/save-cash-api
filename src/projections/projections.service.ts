import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { BankCredit } from '../bank-credits/bank-credit.entity.js';
import { fromCents, toCents } from '../common/money.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { paginateList } from '../common/pagination/paginate-list.js';
import { today } from '../common/today.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { LoanDirection } from '../loans/loan-enums.js';
import { Loan } from '../loans/loan.entity.js';
import { forfeitLapsed } from '../pawns/forfeiture.js';
import { PawnPayment } from '../pawns/pawn-payment.entity.js';
import { PawnStatus } from '../pawns/pawn-status.js';
import { Pawn } from '../pawns/pawn.entity.js';
import { datesBetween } from '../recurring-transactions/recurring-dates.js';
import { RecurringTransaction } from '../recurring-transactions/recurring-transaction.entity.js';
import { SIGNED } from '../savings/savings-ledger.js';
import { IS_MONEY } from '../transactions/payment-method.js';
import { TransactionType } from '../transactions/transaction-type.js';
import {
  findCardEvents,
  summarize,
} from '../transactions/transactions.service.js';
import { BalanceProjectionQueryDto } from './dto/balance-projection-query.dto.js';
import {
  BalanceProjectionDto,
  ProjectedMonthDto,
} from './dto/balance-projection.dto.js';
import {
  byMonth,
  cardPayments,
  creditPayments,
  type ExpectedPayment,
  loanPayments,
  pawnPayments,
} from './expected-payments.js';
import { addMonths, firstDayOf, lastDayOf, monthOf } from './months.js';
import {
  AVERAGE_MONTHS,
  averageOf,
  type ManualTransaction,
  monthsOfHistory,
  sumOf,
  withoutPlanned,
} from './usual-amounts.js';

/** One of the dates of a recurring expense or income. */
interface PlannedTransaction extends ExpectedPayment {
  type: TransactionType;
  cardId: string | null;
  accountId: string | null;
}

/** It only reads: nothing here is ever stored. */
@Injectable()
export class ProjectionsService {
  constructor(private readonly manager: EntityManager) {}

  /** From one snapshot, so that nothing is missing or counts twice. */
  async projectBalance(
    userId: string,
    query: BalanceProjectionQueryDto,
  ): Promise<PageWithTotals<BalanceProjectionDto>> {
    await forfeitLapsed(this.manager, userId);
    return this.manager.transaction('REPEATABLE READ', (manager) =>
      projectBalance(manager, userId, query, today()),
    );
  }
}

/**
 * Each month is its summary, which has what is already recorded even with a
 * later date, and what should still happen: the dates left of the recurring
 * ones, the payments of the debts and, up to the average, everything else.
 */
async function projectBalance(
  manager: EntityManager,
  userId: string,
  { months: count, ...page }: BalanceProjectionQueryDto,
  day: string,
): Promise<PageWithTotals<BalanceProjectionDto>> {
  const current = monthOf(day);
  const months = Array.from({ length: count + 1 }, (_, index) =>
    addMonths(current, index),
  );
  const lastMonth = addMonths(current, count);
  const until = lastDayOf(lastMonth);

  const plans = await manager.findBy(RecurringTransaction, { userId });
  const planned = plans
    .flatMap(plannedUntil(until))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const ofType = (type: TransactionType) =>
    byMonth(planned.filter((transaction) => transaction.type === type));
  const plannedIncome = ofType(TransactionType.Income);
  const plannedExpense = ofType(TransactionType.Expense);
  const fromSavings = byMonth(await paidFromSavings(manager, userId, planned));

  const debts = await findDebtPayments(manager, userId, day, until);
  const loansIn = byMonth(debts.in);
  const loansOut = byMonth(debts.out);
  const cards = new Map(
    cardPayments(
      await manager.findBy(CreditCard, { userId }),
      await findCardEvents(manager, userId, firstDayOf(lastMonth)),
      planned.flatMap(({ cardId, date, amount }) =>
        cardId === null ? [] : [{ cardId, date, amount }],
      ),
      day,
      months,
    ).map((totals) => [totals.month, totals]),
  );

  const { manual, firstDate } = await findManual(
    manager,
    userId,
    plans,
    firstDayOf(addMonths(current, -AVERAGE_MONTHS)),
    until,
  );
  const history = monthsOfHistory(firstDate, current);
  const averageIncome = averageOf(manual, TransactionType.Income, history);
  const averageExpense = averageOf(manual, TransactionType.Expense, history);

  const projected: ProjectedMonthDto[] = [];
  let currentBalance = 0n;
  let previous = 0n;
  for (const month of months) {
    const { data } = await summarize(manager, userId, month, { limit: 1 });
    if (month === current) {
      currentBalance = toCents(data.balance);
      previous = toCents(data.previousBalance);
    }
    const estimatedIncome = atLeastZero(
      averageIncome - sumOf(manual, TransactionType.Income, month),
    );
    const estimatedExpense = atLeastZero(
      averageExpense - sumOf(manual, TransactionType.Expense, month),
    );
    const sum = (recorded: string, ...expected: (bigint | undefined)[]) =>
      expected.reduce<bigint>(
        (total, amount = 0n) => total + amount,
        toCents(recorded),
      );
    const card = cards.get(month);
    const income = sum(data.income, plannedIncome.get(month), estimatedIncome);
    const expense = sum(
      data.expense,
      plannedExpense.get(month),
      estimatedExpense,
    );
    const received = sum(data.loansIn, loansIn.get(month), card?.in);
    const paid = sum(data.loansOut, loansOut.get(month), card?.out);
    const withdrawn = sum(data.savingsWithdrawals, fromSavings.get(month));
    const balance =
      previous +
      income -
      expense +
      received -
      paid +
      toCents(data.initialBalances) +
      withdrawn -
      toCents(data.savingsDeposits);
    projected.push({
      month,
      previousBalance: fromCents(previous),
      income: fromCents(income),
      expense: fromCents(expense),
      estimatedIncome: fromCents(estimatedIncome),
      estimatedExpense: fromCents(estimatedExpense),
      loansIn: fromCents(received),
      loansOut: fromCents(paid),
      initialBalances: data.initialBalances,
      savingsDeposits: data.savingsDeposits,
      savingsWithdrawals: fromCents(withdrawn),
      balance: fromCents(balance),
    });
    previous = balance;
  }

  const { items, meta } = paginateList(
    projected,
    page,
    `projection ${current} ${String(count)}`,
    ({ month }) => ({ value: month.replace('-', ''), id: '' }),
    'ASC',
  );
  const data = {
    currentBalance: fromCents(currentBalance),
    finalBalance: fromCents(previous),
    averageMonths: history.length,
    averageIncome: fromCents(averageIncome),
    averageExpense: fromCents(averageExpense),
    months: items,
  };
  return new PageWithTotals(data, meta);
}

/** Nothing if it's paused or it ended. Until today they're recorded already. */
const plannedUntil =
  (until: string) =>
  (plan: RecurringTransaction): PlannedTransaction[] =>
    plan.nextDate === null
      ? []
      : datesBetween(plan, plan.nextDate, until).map((date) => ({
          date,
          amount: toCents(plan.amount),
          type: plan.type,
          cardId: plan.creditCardId,
          accountId: plan.accountId,
        }));

/**
 * The expenses that a savings account can pay: that money isn't in the balance,
 * so it gives back what they take. `planned` comes by date. Like `recordDue()`,
 * one that it can't pay in full comes from the balance.
 */
async function paidFromSavings(
  manager: EntityManager,
  userId: string,
  planned: PlannedTransaction[],
): Promise<ExpectedPayment[]> {
  const accounts = await manager.query<{ id: string; balance: string }[]>(
    `SELECT "id", "initial_balance" + (
              SELECT COALESCE(SUM(${SIGNED}), 0.00) FROM "savings_movements"
              WHERE "account_id" = "account"."id"
            ) AS "balance"
     FROM "savings_accounts" "account"
     WHERE "user_id" = $1 AND "type" = 'savings' AND "status" = 'active'`,
    [userId],
  );
  const left = new Map(
    accounts.map(({ id, balance }) => [id, toCents(balance)]),
  );
  return planned.filter(({ accountId, amount }) => {
    const balance = accountId === null ? undefined : left.get(accountId);
    if (accountId === null || balance === undefined || balance < amount) {
      return false;
    }
    left.set(accountId, balance - amount);
    return true;
  });
}

/** Without the cards. As in the summary, `affectsBalance: false` counts none. */
async function findDebtPayments(
  manager: EntityManager,
  userId: string,
  day: string,
  until: string,
): Promise<{ in: ExpectedPayment[]; out: ExpectedPayment[] }> {
  const counted = { userId, affectsBalance: true };
  const loans = await manager.findBy(Loan, counted);
  // Of all kinds: bank credits, extra financings and tax debts.
  const credits = await manager.findBy(BankCredit, counted);
  const pawns = await manager.findBy(Pawn, {
    ...counted,
    status: PawnStatus.Active,
  });
  const pawnsPaid = await manager.find(PawnPayment, {
    where: { pawn: { ...counted, status: PawnStatus.Active } },
    order: { date: 'ASC', id: 'ASC' },
  });
  const paymentsOf = (direction: LoanDirection) =>
    loans
      .filter((loan) => loan.direction === direction)
      .flatMap((loan) => loanPayments(loan, day, until));
  return {
    in: paymentsOf(LoanDirection.Lent),
    out: [
      ...paymentsOf(LoanDirection.Borrowed),
      ...credits.flatMap((credit) => creditPayments(credit, day, until)),
      ...pawns.flatMap((pawn) =>
        pawnPayments(
          pawn,
          pawnsPaid.filter(({ pawnId }) => pawnId === pawn.id),
          until,
        ),
      ),
    ],
  };
}

/**
 * What the average is made of: no recurring ones, nor what savings paid, which
 * doesn't change the balance, nor the income of a lost pawn, which happens once.
 */
async function findManual(
  manager: EntityManager,
  userId: string,
  plans: RecurringTransaction[],
  from: string,
  until: string,
): Promise<{ manual: ManualTransaction[]; firstDate: string | null }> {
  const transactions = await manager.query<ManualTransaction[]>(
    `SELECT "date"::text AS "date", "type", "amount",
            "category_id" AS "categoryId", "description"
     FROM "transactions" "transaction"
     WHERE "user_id" = $1 AND "date" BETWEEN $2 AND $3 AND ${IS_MONEY}
       AND "recurring_transaction_id" IS NULL AND "pawn_id" IS NULL
       AND NOT EXISTS (
         SELECT FROM "savings_movements" "movement"
         JOIN "savings_accounts" "account" ON "account"."id" = "account_id"
         WHERE "transaction_id" = "transaction"."id" AND "account"."type" = 'savings'
       )
     ORDER BY "date", "id"`,
    [userId, from, until],
  );
  const [first] = await manager.query<{ date: string | null }[]>(
    `SELECT MIN("date")::text AS "date" FROM "transactions" WHERE "user_id" = $1`,
    [userId],
  );
  return {
    manual: withoutPlanned(transactions, plans),
    firstDate: first?.date ?? null,
  };
}

const atLeastZero = (amount: bigint): bigint => (amount > 0n ? amount : 0n);
