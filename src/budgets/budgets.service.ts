import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { fromCents, toCents } from '../common/money.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { byAmount, paginateList } from '../common/pagination/paginate-list.js';
import { today } from '../common/today.js';
import { IS_MONEY } from '../transactions/payment-method.js';
import { progressOf } from './budget-progress.js';
import { Budget } from './budget.entity.js';
import {
  BudgetResponseDto,
  BudgetsResponseDto,
} from './dto/budget-response.dto.js';
import { BudgetsQueryDto } from './dto/budgets-query.dto.js';
import { SetBudgetDto } from './dto/set-budget.dto.js';

export const expenseCategoryNotFound = (): NotFoundException =>
  new NotFoundException('Expense category not found');

export const budgetNotFound = (): NotFoundException =>
  new NotFoundException('Budget not found');

interface LimitedRow {
  id: string;
  name: string;
  amount: string;
  spent: string;
}

/** What was spent in a category without a limit, or in none. */
interface UnlimitedRow {
  amount: null;
  spent: string;
}

const thisMonth = (): string => today().slice(0, 7);
const firstDayOf = (month: string): string => `${month}-01`;
const sum = (amounts: string[]): bigint =>
  amounts.reduce((total, amount) => total + toCents(amount), 0n);

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class BudgetsService {
  constructor(
    @InjectRepository(Budget)
    private readonly budgets: Repository<Budget>,
  ) {}

  async list(
    userId: string,
    { month = thisMonth(), ...page }: BudgetsQueryDto,
  ): Promise<PageWithTotals<BudgetsResponseDto>> {
    const { limited, unbudgeted } = await this.read(userId, month);
    const amount = sum(limited.map((budget) => budget.amount));
    const spent = sum(limited.map((budget) => budget.spent));
    const { items, meta } = paginateList(
      limited,
      page,
      'budgets',
      ({ usedPercentage, category }) =>
        byAmount(usedPercentage.toString(), category),
    );
    return new PageWithTotals(
      {
        month,
        amount: fromCents(amount),
        spent: fromCents(spent),
        remaining: fromCents(amount - spent),
        unbudgeted: fromCents(unbudgeted),
        budgets: items,
      },
      meta,
    );
  }

  /** Sets the limit from this month on. The months before keep theirs. */
  async set(
    userId: string,
    categoryId: string,
    { amount }: SetBudgetDto,
  ): Promise<BudgetResponseDto> {
    const month = thisMonth();
    // The lock keeps the category until the limit that points to it is saved.
    const saved = await this.budgets.query<unknown[]>(
      `INSERT INTO "budgets" ("category_id", "month", "amount")
       SELECT "id", $3, $4 FROM "categories"
       WHERE "id" = $2 AND "user_id" = $1 AND "type" = 'expense'
       FOR KEY SHARE
       ON CONFLICT ("category_id", "month")
         DO UPDATE SET "amount" = EXCLUDED."amount"
       RETURNING "category_id"`,
      [userId, categoryId, firstDayOf(month), amount],
    );
    if (saved.length === 0) throw expenseCategoryNotFound();

    const { limited } = await this.read(userId, month);
    const budget = limited.find(({ category }) => category.id === categoryId);
    // Deleted by another request right after.
    if (!budget) throw budgetNotFound();
    return budget;
  }

  /** Removes the limit from this month on. The months before keep theirs. */
  async delete(userId: string, categoryId: string): Promise<void> {
    const removed = await this.budgets.query<unknown[]>(
      `INSERT INTO "budgets" ("category_id", "month", "amount")
       SELECT "category_id", $3, NULL FROM (
         SELECT "category_id", "amount"
         FROM "budgets"
         JOIN "categories" "category" ON "category"."id" = "category_id"
         WHERE "category_id" = $2 AND "user_id" = $1 AND "month" <= $3
         ORDER BY "month" DESC
         LIMIT 1
       ) "current"
       WHERE "amount" IS NOT NULL
       ON CONFLICT ("category_id", "month") DO UPDATE SET "amount" = NULL
       RETURNING "category_id"`,
      [userId, categoryId, firstDayOf(thisMonth())],
    );
    if (removed.length === 0) throw budgetNotFound();
  }

  /** In one query, so what is inside and outside the limits always adds up. */
  private async read(
    userId: string,
    month: string,
  ): Promise<{ limited: BudgetResponseDto[]; unbudgeted: bigint }> {
    const rows = await this.budgets.query<(LimitedRow | UnlimitedRow)[]>(
      `WITH "limits" AS (
         SELECT DISTINCT ON ("category_id") "category_id", "amount"
         FROM "budgets"
         JOIN "categories" "category" ON "category"."id" = "category_id"
         WHERE "user_id" = $1 AND "month" <= $2
         ORDER BY "category_id", "month" DESC
       ), "expenses" AS (
         SELECT "category_id", SUM("amount") AS "spent"
         FROM "transactions"
         WHERE "user_id" = $1 AND "type" = 'expense' AND ${IS_MONEY}
           AND "date" >= $2 AND "date" < $2::date + INTERVAL '1 month'
         GROUP BY "category_id"
       )
       SELECT "category"."id", "category"."name", "limits"."amount",
              COALESCE("spent", 0) AS "spent"
       FROM "limits"
       FULL JOIN "expenses" USING ("category_id")
       LEFT JOIN "categories" "category" ON "category"."id" = "category_id"`,
      [userId, firstDayOf(month)],
    );
    return {
      limited: rows
        .filter((row) => row.amount !== null)
        .map(({ id, name, amount, spent }) => ({
          category: { id, name },
          ...progressOf(amount, spent),
        })),
      unbudgeted: sum(
        rows.filter((row) => row.amount === null).map(({ spent }) => spent),
      ),
    };
  }
}
