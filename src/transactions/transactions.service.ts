import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StoredUpload } from '@nestjs/storage';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { Attachment } from '../attachments/attachment.entity.js';
import {
  attachmentNotFound,
  AttachmentsService,
  LockOwner,
} from '../attachments/attachments.service.js';
import { CREDIT_BALANCE } from '../bank-credits/bank-credit.entity.js';
import { violates } from '../common/database-error.js';
import { fromCents } from '../common/money.js';
import { recordLocked, isRecent } from '../common/record-lock.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { Page, PageWithTotals } from '../common/pagination/page.js';
import { byAmount, paginateList } from '../common/pagination/paginate-list.js';
import { paginate } from '../common/pagination/paginate.js';
import { type CardEvent, cardTotals } from '../credit-cards/card-balance.js';
import {
  REWARD_EVENTS,
  rewardsExceeded,
} from '../credit-cards/card-rewards.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { countryNotFound } from '../countries/country-code.js';
import { LOAN_BALANCE } from '../loans/loan.entity.js';
import { forfeitLapsed } from '../pawns/forfeiture.js';
import { invalidAccountPayment } from '../savings/savings-errors.js';
import { SavingsMovementType } from '../savings/savings-enums.js';
import {
  accountAfter,
  type AccountChoice,
  payingAccountOf,
  removeMovement,
  setMovement,
} from '../savings/savings-ledger.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { SummaryQueryDto } from './dto/summary-query.dto.js';
import { SummaryResponseDto } from './dto/summary-response.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import {
  Transaction,
  TRANSACTION_AMOUNT_CHECK,
  TRANSACTION_CARD_KEY,
  TRANSACTION_CATEGORY_KEY,
  TRANSACTION_COUNTRY_KEY,
  TRANSACTION_REMITTANCE_CHECK,
} from './transaction.entity.js';
import {
  IS_MONEY,
  isPoints,
  isReward,
  PaymentMethod,
} from './payment-method.js';
import { remittanceInExpense } from './remittance.js';
import { TransactionType } from './transaction-type.js';
import { uuidV7 } from './uuid-v7.js';

export const transactionNotFound = (): NotFoundException =>
  new NotFoundException('Transaction not found');

const pawnIncome = () =>
  new ConflictException('This income changes only with its pawn', {
    errorCode: 'PAWN_INCOME',
  });

interface SummaryRow {
  previousBalance: string;
  income: string;
  expense: string;
  loansIn: string;
  loansOut: string;
  initialBalances: string;
  savingsDeposits: string;
  savingsWithdrawals: string;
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
      points,
      creditCardId,
      description,
      remittanceSender,
      remittanceCountry,
      remittanceChannel,
      savingsAccountId,
      bankAccountId,
    }: CreateTransactionDto,
  ): Promise<Transaction> {
    const id = uuidV7();
    const payment = paymentOf(NO_CARD, {
      paymentMethod,
      points,
      creditCardId,
    });
    await this.transactions.manager.transaction((manager) =>
      keepRewards(manager, userId, [payment], async () => {
        await manager
          .insert(Transaction, {
            id,
            userId,
            type,
            amount: amount ?? null,
            date,
            categoryId: categoryId ?? null,
            ...payment,
            description: description ?? null,
            remittanceSender,
            remittanceCountry,
            remittanceChannel,
          })
          .catch(rejectWrongReference);
        await moveAccount(manager, id, { savingsAccountId, bankAccountId });
      }),
    );
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  async list(
    userId: string,
    {
      type,
      categoryId,
      paymentMethod,
      creditCardId,
      recurringTransactionId,
      from,
      to,
      ...page
    }: ListTransactionsQueryDto,
  ): Promise<Page<Transaction>> {
    await forfeitLapsed(this.transactions.manager, userId);
    const query = this.transactions
      .createQueryBuilder('transaction')
      .leftJoinAndSelect('transaction.category', 'category')
      .leftJoinAndSelect('transaction.creditCard', 'creditCard')
      .leftJoinAndSelect('transaction.attachment', 'attachment')
      .leftJoinAndSelect('transaction.savingsMovement', 'savings')
      .leftJoinAndSelect('savings.account', 'account')
      .where('transaction.userId = :userId', { userId });
    if (type) query.andWhere('transaction.type = :type', { type });
    if (categoryId) {
      query.andWhere('transaction.categoryId = :categoryId', { categoryId });
    }
    if (paymentMethod) {
      query.andWhere('transaction.paymentMethod = :paymentMethod', {
        paymentMethod,
      });
    }
    if (creditCardId) {
      query.andWhere('transaction.creditCardId = :creditCardId', {
        creditCardId,
      });
    }
    if (recurringTransactionId) {
      query.andWhere(
        'transaction.recurringTransactionId = :recurringTransactionId',
        { recurringTransactionId },
      );
    }
    if (from) query.andWhere('transaction.date >= :from', { from });
    if (to) query.andWhere('transaction.date <= :to', { to });
    return paginate(query, page, 'date');
  }

  /** From one snapshot, so the totals and the categories always add up. */
  async summarize(
    userId: string,
    { month, ...page }: SummaryQueryDto,
  ): Promise<PageWithTotals<SummaryResponseDto>> {
    await forfeitLapsed(this.transactions.manager, userId);
    return this.transactions.manager.transaction('REPEATABLE READ', (manager) =>
      summarize(manager, userId, month, page),
    );
  }

  async get(userId: string, id: string): Promise<Transaction> {
    const transaction = await this.transactions.findOne({
      where: { id, userId },
      relations: {
        category: true,
        creditCard: true,
        attachment: true,
        savingsMovement: { account: true },
      },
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
      points,
      creditCardId,
      description,
      remittanceSender,
      remittanceCountry,
      remittanceChannel,
      savingsAccountId,
      bankAccountId,
    }: UpdateTransactionDto,
  ): Promise<Transaction> {
    // TypeORM leaves out the undefined ones.
    const changes = {
      type,
      amount,
      date,
      categoryId,
      paymentMethod,
      points,
      creditCardId,
      description,
      remittanceSender,
      remittanceCountry,
      remittanceChannel,
    };
    if (
      savingsAccountId !== undefined ||
      bankAccountId !== undefined ||
      Object.values(changes).some((value) => value !== undefined)
    ) {
      await this.transactions.manager.transaction(async (manager) => {
        const old = await lockRecent(manager, userId, id);
        const ofPawn = {
          type,
          amount,
          date,
          paymentMethod,
          points,
          creditCardId,
          savingsAccountId,
          bankAccountId,
          remittanceSender,
          remittanceCountry,
          remittanceChannel,
        };
        if (
          old.pawnId !== null &&
          Object.values(ofPawn).some((value) => value !== undefined)
        ) {
          throw pawnIncome();
        }
        const payment = paymentOf(old, changes);
        await keepRewards(manager, userId, [old, payment], async () => {
          await manager
            .update(
              Transaction,
              { id },
              {
                ...changes,
                ...payment,
                // The user just said how it was paid.
                ...([
                  paymentMethod,
                  creditCardId,
                  savingsAccountId,
                  bankAccountId,
                ].some((value) => value !== undefined) && {
                  accountIssue: null,
                }),
                // A category is of one type, so another type leaves it behind.
                ...(type !== undefined &&
                  type !== old.type &&
                  categoryId === undefined && { categoryId: null }),
                // And an expense has no remittance: what comes is rejected.
                ...(type === TransactionType.Expense && {
                  remittanceSender: remittanceSender ?? null,
                  remittanceCountry: remittanceCountry ?? null,
                  remittanceChannel: remittanceChannel ?? null,
                }),
              },
            )
            .catch(rejectWrongReference);
          await moveAccount(manager, id, { savingsAccountId, bankAccountId });
        });
      });
    }
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<void> {
    await this.transactions.manager.transaction(async (manager) => {
      const old = await lockRecent(manager, userId, id);
      if (old.pawnId !== null) throw pawnIncome();
      await keepRewards(manager, userId, [old], async () => {
        await removeMovement(manager, { transactionId: id });
        await manager.delete(Transaction, { id });
      });
    });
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

/** What happened to the user's cards until the end of the month of `firstDay`. */
export const findCardEvents = (
  manager: EntityManager,
  userId: string,
  firstDay: string,
): Promise<CardEvent[]> =>
  manager.query<CardEvent[]>(
    `SELECT "card"."id" AS "cardId", "initial_balance" AS "initialBalance",
            "event"."date"::text AS "date", "kind", SUM("amount") AS "amount"
     FROM (
       SELECT "credit_card_id" AS "card_id", "date", "amount",
              CASE "type" WHEN 'expense' THEN 'expense' ELSE 'refund' END AS "kind"
       FROM "transactions"
       WHERE "user_id" = $1 AND "payment_method" = 'credit_card'
       UNION ALL
       SELECT "card_id", "date", "amount", 'payment' FROM "credit_card_payments"
     ) "event"
     JOIN "credit_cards" "card" ON "card"."id" = "card_id"
     WHERE "user_id" = $1 AND "event"."date" < $2::date + INTERVAL '1 month'
     GROUP BY "card"."id", "event"."date", "kind"
     -- The kinds in alphabetical order are the one that cardTotals() needs.
     ORDER BY "card"."id", "event"."date", "kind"`,
    [userId, firstDay],
  );

/** Call `forfeitLapsed()` before the transaction of the manager. */
export async function summarize(
  manager: EntityManager,
  userId: string,
  month: string,
  page: PageQueryDto,
): Promise<PageWithTotals<SummaryResponseDto>> {
  const firstDay = `${month}-01`;
  const events = await findCardEvents(manager, userId, firstDay);
  const cards = cardTotals(events, firstDay);
  const rows = await manager.query<[SummaryRow, ...SummaryRow[]]>(
    `WITH "counted_loans" AS (
         SELECT "id", "date", "amount", "direction"
         FROM "loans"
         -- A loan that was paid in full doesn't count, not even its interest.
         WHERE "user_id" = $1 AND "affects_balance" AND ${LOAN_BALANCE} > 0
       ), "counted_credits" AS (
         SELECT "id", "date", "amount", "has_tax_amnesty" IS NOT NULL AS "is_tax"
         FROM "bank_credits"
         -- A tax debt never brought money in, so what it cost counts forever.
         WHERE "user_id" = $1 AND "affects_balance"
           AND (${CREDIT_BALANCE} > 0 OR "has_tax_amnesty" IS NOT NULL)
       ), "counted_pawns" AS (
         SELECT "id", "date", "amount", "status"
         FROM "pawns"
         WHERE "user_id" = $1 AND "affects_balance" AND "status" <> 'redeemed'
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
         SELECT "date", "amount", TRUE FROM "counted_credits" WHERE NOT "is_tax"
         UNION ALL
         SELECT "payment"."date", "payment"."amount", FALSE
         FROM "bank_credit_payments" "payment"
         JOIN "counted_credits" "credit" ON "credit"."id" = "credit_id"
         UNION ALL
         -- The money of a forfeited one is already an income, in transactions.
         SELECT "date", "amount", TRUE FROM "counted_pawns"
         WHERE "status" = 'active'
         UNION ALL
         SELECT "payment"."date", "payment"."amount", FALSE
         FROM "pawn_payments" "payment"
         JOIN "counted_pawns" "pawn" ON "pawn"."id" = "pawn_id"
       ), "loan_totals" AS (
         SELECT COALESCE(SUM(CASE WHEN "received" THEN "amount" ELSE -"amount" END)
                  FILTER (WHERE "date" < $2::date), 0.00) - $3::numeric(20,2) AS "previous",
                COALESCE(SUM("amount")
                  FILTER (WHERE "received" AND "date" >= $2::date), 0.00) + $4::numeric(20,2) AS "in",
                COALESCE(SUM("amount")
                  FILTER (WHERE NOT "received" AND "date" >= $2::date), 0.00) + $5::numeric(20,2) AS "out"
         FROM "loan_flows"
         WHERE "date" < $2::date + INTERVAL '1 month'
       ), "savings_flows" AS (
         -- The interest stays in the account, so it counts when it's withdrawn.
         SELECT "movement"."date", "movement"."amount",
                "movement"."type" = 'withdrawal' AS "received"
         FROM "savings_movements" "movement"
         JOIN "savings_accounts" "account" ON "account"."id" = "account_id"
         -- In the other accounts the money is as available as in cash.
         WHERE "user_id" = $1 AND "account"."type" = 'savings'
           AND "movement"."type" <> 'interest'
           -- If the debt doesn't count, neither does the money that paid it.
           AND NOT EXISTS (
             SELECT FROM "loan_movements" "payment"
             JOIN "loans" "debt" ON "debt"."id" = "loan_id"
             WHERE "payment"."id" = "loan_movement_id" AND NOT "affects_balance"
           ) AND NOT EXISTS (
             SELECT FROM "bank_credit_payments" "payment"
             JOIN "bank_credits" "debt" ON "debt"."id" = "credit_id"
             WHERE "payment"."id" = "bank_credit_payment_id" AND NOT "affects_balance"
           ) AND NOT EXISTS (
             SELECT FROM "pawn_payments" "payment"
             JOIN "pawns" "debt" ON "debt"."id" = "pawn_id"
             WHERE "payment"."id" = "pawn_payment_id" AND NOT "affects_balance"
           )
         UNION ALL
         SELECT "date", "amount", FALSE FROM "term_deposits"
         WHERE "user_id" = $1 AND NOT "is_preexisting"
         UNION ALL
         -- With its interest, as the savings.
         SELECT "withdrawn_on", "withdrawn_amount", TRUE FROM "term_deposits"
         WHERE "user_id" = $1 AND "withdrawn_on" IS NOT NULL
         UNION ALL
         -- A withdrawal has its gain too. One of nothing is a total loss.
         SELECT "movement"."date", "movement"."amount",
                "movement"."type" = 'withdrawal'
         FROM "investment_movements" "movement"
         JOIN "investments" "investment" ON "investment"."id" = "investment_id"
         WHERE "user_id" = $1 AND NOT ("is_opening" AND "is_preexisting")
       ), "savings_totals" AS (
         SELECT COALESCE(SUM(CASE WHEN "received" THEN "amount" ELSE -"amount" END)
                  FILTER (WHERE "date" < $2::date), 0.00) AS "previous",
                COALESCE(SUM("amount")
                  FILTER (WHERE NOT "received" AND "date" >= $2::date), 0.00) AS "deposits",
                COALESCE(SUM("amount")
                  FILTER (WHERE "received" AND "date" >= $2::date), 0.00) AS "withdrawals"
         FROM "savings_flows"
         WHERE "date" < $2::date + INTERVAL '1 month'
       ), "initial_totals" AS (
         SELECT COALESCE(SUM("initial_balance")
                  FILTER (WHERE "date" < $2::date), 0.00) AS "previous",
                COALESCE(SUM("initial_balance")
                  FILTER (WHERE "date" >= $2::date), 0.00) AS "month"
         FROM "savings_accounts"
         WHERE "user_id" = $1 AND "type" <> 'savings' AND "counts_initial_balance"
           AND "date" < $2::date + INTERVAL '1 month'
       ), "previous" AS (
         SELECT COALESCE(
                  SUM(CASE "type" WHEN 'income' THEN "amount" ELSE -"amount" END),
                  0.00
                ) AS "balance"
         FROM "transactions"
         WHERE "user_id" = $1 AND "date" < $2::date AND ${IS_MONEY}
       ), "groups" AS (
         SELECT "category_id",
                SUM("amount") FILTER (WHERE "type" = 'income') AS "received",
                SUM("amount") FILTER (WHERE "type" = 'expense') AS "spent"
         FROM "transactions"
         WHERE "user_id" = $1
           AND "date" >= $2::date
           AND "date" < $2::date + INTERVAL '1 month'
           AND ${IS_MONEY}
         GROUP BY "category_id"
       )
       SELECT "previous"."balance" + "loan_totals"."previous"
                + "savings_totals"."previous" + "initial_totals"."previous" AS "previousBalance",
              COALESCE(SUM("received") OVER (), 0.00) AS "income",
              COALESCE(SUM("spent") OVER (), 0.00) AS "expense",
              "loan_totals"."in" AS "loansIn",
              "loan_totals"."out" AS "loansOut",
              "initial_totals"."month" AS "initialBalances",
              "savings_totals"."deposits" AS "savingsDeposits",
              "savings_totals"."withdrawals" AS "savingsWithdrawals",
              "previous"."balance" + "loan_totals"."previous"
                + "savings_totals"."previous" + "initial_totals"."previous"
                + "initial_totals"."month"
                + COALESCE(SUM("received") OVER (), 0.00)
                - COALESCE(SUM("spent") OVER (), 0.00)
                + "loan_totals"."in" - "loan_totals"."out"
                + "savings_totals"."withdrawals" - "savings_totals"."deposits" AS "balance",
              "category"."id" AS "categoryId",
              "category"."name" AS "categoryName",
              "spent"
       FROM "previous"
       CROSS JOIN "loan_totals"
       CROSS JOIN "savings_totals"
       CROSS JOIN "initial_totals"
       LEFT JOIN "groups" ON TRUE
       LEFT JOIN "categories" "category" ON "category"."id" = "category_id"`,
    [
      userId,
      firstDay,
      fromCents(cards.previous),
      fromCents(cards.in),
      fromCents(cards.out),
    ],
  );
  const [
    {
      previousBalance,
      income,
      expense,
      loansIn,
      loansOut,
      initialBalances,
      savingsDeposits,
      savingsWithdrawals,
      balance,
    },
  ] = rows;
  const expenses = rows.flatMap(({ categoryId, categoryName, spent }) =>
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
  );
  const { items, meta } = paginateList(
    expenses,
    page,
    `expenses ${month}`,
    ({ category, total }) => byAmount(total, category),
  );
  const data = {
    month,
    previousBalance,
    income,
    expense,
    loansIn,
    loansOut,
    initialBalances,
    savingsDeposits,
    savingsWithdrawals,
    balance,
    expensesByCategory: items,
  };
  return new PageWithTotals(data, meta);
}

/**
 * After a change, makes the movement in the account match it: a withdrawal for
 * an expense, or a deposit for an income. Without a new account it keeps the one
 * that it had, if that one can still have it. Savings only pay expenses.
 */
async function moveAccount(
  manager: EntityManager,
  id: string,
  choice: AccountChoice,
): Promise<void> {
  const paid = { transactionId: id };
  const account = await accountAfter(manager, paid, choice);
  if (!account) return removeMovement(manager, paid);
  const transaction = await manager.findOneByOrFail(Transaction, { id });
  const { userId, type, paymentMethod, amount, date, description } =
    transaction;
  const isExpense = type === TransactionType.Expense;
  if (
    !(isExpense || account.isBank) ||
    paymentMethod !== PaymentMethod.Cash ||
    amount === null
  ) {
    if (payingAccountOf(choice)) throw invalidAccountPayment(account);
    return removeMovement(manager, paid);
  }
  await setMovement(manager, userId, account, paid, {
    type: isExpense
      ? SavingsMovementType.Withdrawal
      : SavingsMovementType.Deposit,
    amount,
    date,
    description,
  });
}

type Payment = Pick<Transaction, 'paymentMethod' | 'creditCardId' | 'points'>;

const NO_CARD: Payment = {
  paymentMethod: PaymentMethod.Cash,
  creditCardId: null,
  points: null,
};

/**
 * The payment after a change. Everything but cash has a card, and only points
 * and miles have, always, how many.
 */
function paymentOf(
  old: Payment,
  { paymentMethod, creditCardId, points }: Partial<Payment>,
): Payment {
  const { method, card } =
    paymentMethod === undefined && creditCardId === undefined
      ? { method: old.paymentMethod, card: old.creditCardId }
      : methodAndCard(old, paymentMethod, creditCardId);
  // Without the ones that it had, if it isn't paid with points any more.
  const usual = isPoints(method) ? old.points : null;
  const newPoints = points === undefined ? usual : points;
  if (isPoints(method) !== (newPoints !== null)) {
    throw new BadRequestException(
      'Points are required with points or miles, and only with them',
      { errorCode: 'INVALID_POINTS' },
    );
  }
  return { paymentMethod: method, creditCardId: card, points: newPoints };
}

function methodAndCard(
  old: Payment,
  paymentMethod: PaymentMethod | undefined,
  creditCardId: string | null | undefined,
): { method: PaymentMethod; card: string | null } {
  const isCash = paymentMethod === PaymentMethod.Cash;
  const card =
    creditCardId === undefined && !isCash
      ? old.creditCardId
      : (creditCardId ?? null);
  const wasCash = old.paymentMethod === PaymentMethod.Cash;
  const usual = wasCash ? PaymentMethod.CreditCard : old.paymentMethod;
  const method = paymentMethod ?? (card === null ? PaymentMethod.Cash : usual);
  if ((method === PaymentMethod.Cash) !== (card === null)) {
    throw new BadRequestException(
      'Payment method and credit card do not match',
      { errorCode: 'INVALID_PAYMENT_METHOD' },
    );
  }
  return { method, card };
}

/** For a change: throws if it doesn't exist or was recorded too long ago. */
async function lockRecent(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<Transaction> {
  const transaction = await manager.findOne(Transaction, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!transaction) throw transactionNotFound();
  if (!(await manager.existsBy(Transaction, { id, createdAt: isRecent() }))) {
    throw recordLocked();
  }
  return transaction;
}

/**
 * Makes a change to transactions with those payments, and undoes it if more
 * rewards of a card end up spent than received. The lock on the card keeps two
 * expenses from using the same ones.
 */
async function keepRewards(
  manager: EntityManager,
  userId: string,
  payments: Payment[],
  makeChange: () => Promise<void>,
): Promise<void> {
  const cardIds = payments.flatMap(({ paymentMethod, creditCardId }) =>
    creditCardId !== null && isReward(paymentMethod) ? [creditCardId] : [],
  );
  if (cardIds.length === 0) return makeChange();

  await manager.find(CreditCard, {
    select: { id: true },
    where: { id: In(cardIds), userId },
    order: { id: 'ASC' },
    lock: { mode: 'pessimistic_write' },
  });
  await makeChange();
  const overspent = await manager.query<unknown[]>(
    `SELECT FROM ${REWARD_EVENTS} "event"
     WHERE "user_id" = $1 AND "card_id" = ANY($2::uuid[])
     GROUP BY "card_id", "reward"
     HAVING SUM("signed") < 0`,
    [userId, cardIds],
  );
  if (overspent.length > 0) throw rewardsExceeded();
}

function rejectWrongReference(error: unknown): never {
  if (violates(error, TRANSACTION_CATEGORY_KEY)) {
    throw new BadRequestException('Category not found for this type', {
      errorCode: 'INVALID_CATEGORY',
    });
  }
  if (violates(error, TRANSACTION_AMOUNT_CHECK)) {
    throw new BadRequestException('Amount is required', {
      errorCode: 'AMOUNT_REQUIRED',
    });
  }
  if (violates(error, TRANSACTION_COUNTRY_KEY)) throw countryNotFound();
  if (violates(error, TRANSACTION_REMITTANCE_CHECK)) {
    throw remittanceInExpense();
  }
  if (violates(error, TRANSACTION_CARD_KEY)) {
    throw new BadRequestException('Credit card not found', {
      errorCode: 'CREDIT_CARD_NOT_FOUND',
    });
  }
  throw error;
}
