import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StoredUpload } from '@nestjs/storage';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attachment } from '../attachments/attachment.entity.js';
import {
  attachmentNotFound,
  AttachmentsService,
  LockOwner,
} from '../attachments/attachments.service.js';
import { CREDIT_BALANCE } from '../bank-credits/bank-credit.entity.js';
import { violates } from '../common/database-error.js';
import { recordLocked, isRecent } from '../common/record-lock.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { LOAN_BALANCE } from '../loans/loan.entity.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { SummaryResponseDto } from './dto/summary-response.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import {
  Transaction,
  TRANSACTION_CARD_KEY,
  TRANSACTION_CATEGORY_KEY,
} from './transaction.entity.js';
import { PaymentMethod } from './payment-method.js';
import { uuidV7 } from './uuid-v7.js';

export const transactionNotFound = (): NotFoundException =>
  new NotFoundException('Transaction not found');

interface SummaryRow {
  previousBalance: string;
  income: string;
  expense: string;
  loansIn: string;
  loansOut: string;
  balance: string;
  categoryId: string | null;
  categoryName: string | null;
  /** Null in a group with only incomes, or in a month with nothing. */
  spent: string | null;
}

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    private readonly attachments: AttachmentsService,
  ) {}

  async create(
    userId: string,
    {
      type,
      amount,
      date,
      categoryId,
      paymentMethod,
      creditCardId,
      description,
    }: CreateTransactionDto,
  ): Promise<Transaction> {
    const id = uuidV7();
    await this.transactions
      .insert({
        id,
        userId,
        type,
        amount,
        date,
        categoryId: categoryId ?? null,
        creditCardId: cardOf(paymentMethod, creditCardId) ?? null,
        description: description ?? null,
      })
      .catch(rejectWrongReference);
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  list(
    userId: string,
    {
      type,
      categoryId,
      paymentMethod,
      creditCardId,
      from,
      to,
      ...page
    }: ListTransactionsQueryDto,
  ): Promise<Page<Transaction>> {
    const query = this.transactions
      .createQueryBuilder('transaction')
      .leftJoinAndSelect('transaction.category', 'category')
      .leftJoinAndSelect('transaction.creditCard', 'creditCard')
      .leftJoinAndSelect('transaction.attachment', 'attachment')
      .where('transaction.userId = :userId', { userId });
    if (type) query.andWhere('transaction.type = :type', { type });
    if (categoryId) {
      query.andWhere('transaction.categoryId = :categoryId', { categoryId });
    }
    if (paymentMethod) {
      const has =
        paymentMethod === PaymentMethod.CreditCard ? 'NOT NULL' : 'NULL';
      query.andWhere(`transaction.creditCardId IS ${has}`);
    }
    if (creditCardId) {
      query.andWhere('transaction.creditCardId = :creditCardId', {
        creditCardId,
      });
    }
    if (from) query.andWhere('transaction.date >= :from', { from });
    if (to) query.andWhere('transaction.date <= :to', { to });
    return paginate(query, page, 'date');
  }

  /** One query, so the totals and the categories always add up. */
  async summarize(userId: string, month: string): Promise<SummaryResponseDto> {
    const rows = await this.transactions.query<[SummaryRow, ...SummaryRow[]]>(
      `WITH "counted_loans" AS (
         SELECT "id", "date", "amount", "direction"
         FROM "loans"
         -- A loan that was paid in full doesn't count, not even its interest.
         WHERE "user_id" = $1 AND "affects_balance" AND ${LOAN_BALANCE} > 0
       ), "counted_credits" AS (
         SELECT "id", "date", "amount"
         FROM "bank_credits"
         WHERE "user_id" = $1 AND "affects_balance" AND ${CREDIT_BALANCE} > 0
       ), "card_events" AS (
         SELECT "credit_card_id" AS "card_id", "date", "id", "amount",
                CASE "type" WHEN 'expense' THEN 'expense' ELSE 'refund' END AS "kind"
         FROM "transactions"
         WHERE "user_id" = $1 AND "credit_card_id" IS NOT NULL
         UNION ALL
         SELECT "card_id", "payment"."date", "payment"."id", "amount", 'payment'
         FROM "credit_card_payments" "payment"
         JOIN "credit_cards" "card" ON "card"."id" = "card_id"
         WHERE "user_id" = $1
       ), "card_flows" AS (
         -- What was bought with a card is already an expense. A payment covers
         -- that first, and only the rest of it leaves the balance: each time
         -- that the payments go further ahead of the expenses than ever before.
         -- "kind" in order puts the expenses of a day before its payments.
         SELECT "date", "kind",
                "ahead" - LAG("ahead", 1, 0.00) OVER "card" AS "not_an_expense"
         FROM (
           SELECT *, GREATEST(MAX("difference") OVER "card", 0.00) AS "ahead"
           FROM (
             SELECT *,
                    SUM(CASE "kind" WHEN 'expense' THEN -"amount" ELSE "amount" END)
                      OVER "card" AS "difference"
             FROM "card_events"
             WINDOW "card" AS (PARTITION BY "card_id" ORDER BY "date", "kind", "id")
           ) "sums"
           WINDOW "card" AS (PARTITION BY "card_id" ORDER BY "date", "kind", "id")
         ) "peaks"
         WINDOW "card" AS (PARTITION BY "card_id" ORDER BY "date", "kind", "id")
       ), "loan_flows" AS (
         SELECT "date", "amount", "direction" = 'borrowed' AS "received"
         FROM "counted_loans"
         UNION ALL
         -- Who gets a payment is the one who didn't get the loan.
         SELECT "movement"."date", "movement"."amount",
                ("direction" = 'borrowed') <> ("type" = 'payment')
         FROM "loan_movements" "movement"
         JOIN "counted_loans" "loan" ON "loan"."id" = "loan_id"
         UNION ALL
         SELECT "date", "amount", TRUE FROM "counted_credits"
         UNION ALL
         SELECT "payment"."date", "payment"."amount", FALSE
         FROM "bank_credit_payments" "payment"
         JOIN "counted_credits" "credit" ON "credit"."id" = "credit_id"
         UNION ALL
         SELECT "date", "not_an_expense", FALSE
         FROM "card_flows" WHERE "kind" = 'payment'
       ), "loan_totals" AS (
         SELECT COALESCE(SUM(CASE WHEN "received" THEN "amount" ELSE -"amount" END)
                  FILTER (WHERE "date" < $2::date), 0.00) AS "previous",
                COALESCE(SUM("amount")
                  FILTER (WHERE "received" AND "date" >= $2::date), 0.00) AS "in",
                COALESCE(SUM("amount")
                  FILTER (WHERE NOT "received" AND "date" >= $2::date), 0.00) AS "out"
         FROM "loan_flows"
         WHERE "date" < $2::date + INTERVAL '1 month'
       ), "previous" AS (
         SELECT COALESCE(
                  SUM(CASE "type" WHEN 'income' THEN "amount" ELSE -"amount" END),
                  0.00
                ) AS "balance"
         FROM "transactions"
         WHERE "user_id" = $1 AND "date" < $2::date
       ), "groups" AS (
         SELECT "category_id",
                SUM("amount") FILTER (WHERE "type" = 'income') AS "received",
                SUM("amount") FILTER (WHERE "type" = 'expense') AS "spent"
         FROM "transactions"
         WHERE "user_id" = $1
           AND "date" >= $2::date
           AND "date" < $2::date + INTERVAL '1 month'
         GROUP BY "category_id"
       )
       SELECT "previous"."balance" + "loan_totals"."previous" AS "previousBalance",
              COALESCE(SUM("received") OVER (), 0.00) AS "income",
              COALESCE(SUM("spent") OVER (), 0.00) AS "expense",
              "loan_totals"."in" AS "loansIn",
              "loan_totals"."out" AS "loansOut",
              "previous"."balance" + "loan_totals"."previous"
                + COALESCE(SUM("received") OVER (), 0.00)
                - COALESCE(SUM("spent") OVER (), 0.00)
                + "loan_totals"."in" - "loan_totals"."out" AS "balance",
              "category"."id" AS "categoryId",
              "category"."name" AS "categoryName",
              "spent"
       FROM "previous"
       CROSS JOIN "loan_totals"
       LEFT JOIN "groups" ON TRUE
       LEFT JOIN "categories" "category" ON "category"."id" = "category_id"
       ORDER BY "spent" DESC NULLS LAST, "category"."name", "category"."id"`,
      [userId, `${month}-01`],
    );
    const [{ previousBalance, income, expense, loansIn, loansOut, balance }] =
      rows;
    return {
      month,
      previousBalance,
      income,
      expense,
      loansIn,
      loansOut,
      balance,
      expensesByCategory: rows.flatMap(({ categoryId, categoryName, spent }) =>
        spent === null
          ? []
          : [
              {
                category:
                  categoryId !== null && categoryName !== null
                    ? { id: categoryId, name: categoryName }
                    : null,
                total: spent,
              },
            ],
      ),
    };
  }

  async get(userId: string, id: string): Promise<Transaction> {
    const transaction = await this.transactions.findOne({
      where: { id, userId },
      relations: { category: true, creditCard: true, attachment: true },
    });
    if (!transaction) throw transactionNotFound();
    return transaction;
  }

  async update(
    userId: string,
    id: string,
    {
      type,
      amount,
      date,
      categoryId,
      paymentMethod,
      creditCardId,
      description,
    }: UpdateTransactionDto,
  ): Promise<Transaction> {
    // TypeORM leaves out the undefined ones.
    const changes = {
      type,
      amount,
      date,
      categoryId,
      creditCardId: cardOf(paymentMethod, creditCardId),
      description,
    };
    if (Object.values(changes).some((value) => value !== undefined)) {
      const query = this.transactions
        .createQueryBuilder()
        .update()
        .set({
          ...changes,
          // A category is of one type, so another type leaves it behind.
          ...(type !== undefined &&
            categoryId === undefined && {
              categoryId: () =>
                'CASE WHEN "type" = :newType THEN "category_id" END',
            }),
        })
        .where({ id, userId, createdAt: isRecent() })
        .setParameter('newType', type);
      const { affected } = await query.execute().catch(rejectWrongReference);
      if (!affected) {
        await this.get(userId, id);
        throw recordLocked();
      }
    }
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.transactions.delete({
      id,
      userId,
      createdAt: isRecent(),
    });
    if (!affected) {
      await this.get(userId, id);
      throw recordLocked();
    }
    await this.attachments.purge();
  }

  async attach(
    userId: string,
    id: string,
    file: StoredUpload,
  ): Promise<Attachment> {
    await this.attachments.attach(
      { transactionId: id },
      file,
      lockTransaction(userId, id),
    );
    return this.attachments.get({ transactionId: id });
  }

  async getAttachment(userId: string, id: string): Promise<Attachment> {
    const { attachment } = await this.get(userId, id);
    if (!attachment) throw attachmentNotFound();
    return attachment;
  }

  async detach(userId: string, id: string): Promise<void> {
    await this.attachments.detach(
      { transactionId: id },
      lockTransaction(userId, id),
    );
  }
}

/** Returns whether it was recorded too long ago to change. */
const lockTransaction =
  (userId: string, id: string): LockOwner =>
  async (manager) => {
    const transaction = await manager.findOne(Transaction, {
      where: { id, userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!transaction) throw transactionNotFound();
    return !(await manager.existsBy(Transaction, {
      id,
      createdAt: isRecent(),
    }));
  };

/** The card to save. TypeORM leaves it as it is if it's undefined. */
function cardOf(
  method: PaymentMethod | undefined,
  creditCardId: string | null | undefined,
): string | null | undefined {
  if (method === undefined) return creditCardId;
  if ((method === PaymentMethod.CreditCard) !== Boolean(creditCardId)) {
    throw new BadRequestException(
      'Payment method and credit card do not match',
      { errorCode: 'INVALID_PAYMENT_METHOD' },
    );
  }
  return creditCardId ?? null;
}

function rejectWrongReference(error: unknown): never {
  if (violates(error, TRANSACTION_CATEGORY_KEY)) {
    throw new BadRequestException('Category not found for this type', {
      errorCode: 'INVALID_CATEGORY',
    });
  }
  if (violates(error, TRANSACTION_CARD_KEY)) {
    throw new BadRequestException('Credit card not found', {
      errorCode: 'CREDIT_CARD_NOT_FOUND',
    });
  }
  throw error;
}
