import { HttpException } from '@nestjs/common';
import { EntityManager, LessThanOrEqual } from 'typeorm';
import { today } from '../common/today.js';
import { SavingsAccount } from '../savings/savings-account.entity.js';
import { SavingsMovementType } from '../savings/savings-enums.js';
import { isBankAccount, setMovement } from '../savings/savings-ledger.js';
import { PaymentMethod } from '../transactions/payment-method.js';
import { TransactionType } from '../transactions/transaction-type.js';
import { Transaction } from '../transactions/transaction.entity.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { datesBetween, dayAfter, firstDateFrom } from './recurring-dates.js';
import { RecurringTransaction } from './recurring-transaction.entity.js';

/**
 * Records the user's recurring expenses and incomes until today, each on its
 * own date. `RecordDueInterceptor` calls it before every request, so it needs
 * no scheduled job, and what the user sees is never late.
 */
export async function recordDue(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  const day = today();
  const due = { userId, nextDate: LessThanOrEqual(day) };
  if (!(await manager.existsBy(RecurringTransaction, due))) return;
  await manager.transaction(async (transaction) => {
    // The lock leaves out the ones that another request recorded meanwhile.
    const plans = await transaction.find(RecurringTransaction, {
      where: due,
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const pending = plans.flatMap((plan) =>
      plan.nextDate === null
        ? []
        : datesBetween(plan, plan.nextDate, day).map((date) => ({
            plan,
            date,
          })),
    );
    // By date, and the incomes of a day first: they can pay its expenses.
    const order = ({ plan, date }: (typeof pending)[number]) =>
      `${date} ${plan.type === TransactionType.Income ? '0' : '1'}`;
    pending.sort((a, b) => (order(a) < order(b) ? -1 : 1));
    for (const { plan, date } of pending) await record(transaction, plan, date);

    for (const plan of plans) {
      await transaction.update(
        RecurringTransaction,
        { id: plan.id },
        {
          nextDate: firstDateFrom(plan, dayAfter(day)),
          lastDate: day,
          // It's not a change of the user.
          updatedAt: () => '"updated_at"',
        },
      );
    }
  });
}

/**
 * The expense or income always counts. If its account can't take it, such as
 * one without enough money, it stays out of the account and says why in
 * `accountIssue`, for the user to correct it.
 */
async function record(
  manager: EntityManager,
  plan: RecurringTransaction,
  date: string,
): Promise<void> {
  const { userId, type, name, amount, categoryId, creditCardId } = plan;
  const id = uuidV7();
  await manager.insert(Transaction, {
    id,
    userId,
    recurringTransactionId: plan.id,
    type,
    amount,
    date,
    categoryId,
    creditCardId,
    paymentMethod:
      creditCardId === null ? PaymentMethod.Cash : PaymentMethod.CreditCard,
    description: name,
    remittanceSender: plan.remittanceSender,
    remittanceCountry: plan.remittanceCountry,
    remittanceChannel: plan.remittanceChannel,
  });
  if (plan.accountId === null) return;
  const account = await manager.findOneBy(SavingsAccount, {
    id: plan.accountId,
  });
  if (!account) return;
  try {
    // Nested, it's a savepoint: a failure undoes only this movement.
    await manager.transaction((nested) =>
      setMovement(
        nested,
        userId,
        { id: account.id, isBank: isBankAccount(account) },
        { transactionId: id },
        {
          type:
            type === TransactionType.Expense
              ? SavingsMovementType.Withdrawal
              : SavingsMovementType.Deposit,
          amount,
          date,
          description: name,
        },
      ),
    );
  } catch (error) {
    if (!(error instanceof HttpException) || !error.errorCode) throw error;
    await manager.update(
      Transaction,
      { id },
      { accountIssue: error.errorCode },
    );
  }
}
