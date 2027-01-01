import { EntityManager } from 'typeorm';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { SavingsAccount } from './savings-account.entity.js';
import { SavingsAccountStatus, SavingsMovementType } from './savings-enums.js';
import {
  insufficientSavings,
  movementBeforeAccount,
  payingAccountNotFound,
} from './savings-errors.js';
import { SavingsMovement } from './savings-movement.entity.js';

/** What a movement adds to its account. */
export const SIGNED = `CASE "type" WHEN 'withdrawal' THEN -"amount" ELSE "amount" END`;

/** What was paid from an account: an expense, or a payment of a debt. */
export type PaidFromSavings =
  | { transactionId: string }
  | { loanMovementId: string }
  | { bankCreditPaymentId: string }
  | { creditCardPaymentId: string }
  | { pawnPaymentId: string }
  | { termDepositId: string };

/** Until the end, no other request can take money from the account. */
export const lockAccount = (
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<SavingsAccount | null> =>
  manager.findOne(SavingsAccount, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });

/**
 * Records what was paid as a withdrawal, in place of the one that it had. The
 * withdrawal goes away with the payment, by the foreign key, and that gives the
 * money back to the account. Lock what is paid first, and then call this.
 */
export async function payFromSavings(
  manager: EntityManager,
  userId: string,
  accountId: string,
  paid: PaidFromSavings,
  {
    amount,
    date,
    description,
  }: Pick<SavingsMovement, 'amount' | 'date'> & { description?: string | null },
): Promise<void> {
  const account = await lockAccount(manager, userId, accountId);
  const old = await manager.findOneBy(SavingsMovement, paid);
  const isOpen = account?.status === SavingsAccountStatus.Active;
  if (!account || (!isOpen && old?.accountId !== accountId)) {
    throw payingAccountNotFound();
  }
  const withdrawal = {
    accountId,
    amount,
    date,
    description: description ?? null,
  };
  if (old) {
    await manager.update(SavingsMovement, { id: old.id }, withdrawal);
  } else {
    await manager.insert(SavingsMovement, {
      ...withdrawal,
      ...paid,
      id: uuidV7(),
      type: SavingsMovementType.Withdrawal,
    });
  }
  await checkMoney(manager, accountId);
}

/**
 * Records what a term deposit gave back as a deposit in the account. Lock the
 * term deposit first, and then call this.
 */
export async function payIntoSavings(
  manager: EntityManager,
  userId: string,
  accountId: string,
  termDepositId: string,
  deposit: Pick<SavingsMovement, 'amount' | 'date' | 'description'>,
): Promise<void> {
  const account = await lockAccount(manager, userId, accountId);
  if (account?.status !== SavingsAccountStatus.Active) {
    throw payingAccountNotFound();
  }
  await manager.insert(SavingsMovement, {
    ...deposit,
    id: uuidV7(),
    accountId,
    type: SavingsMovementType.Deposit,
    termDepositPayoutId: termDepositId,
  });
  await checkMoney(manager, accountId);
}

/**
 * Takes that money out of the account again, and then makes the change. Throws
 * if it was spent.
 */
export async function undoPayIntoSavings(
  manager: EntityManager,
  userId: string,
  termDepositId: string,
  makeChange: () => Promise<void>,
): Promise<void> {
  const payout = { termDepositPayoutId: termDepositId };
  const movement = await manager.findOneBy(SavingsMovement, payout);
  if (movement) {
    await lockAccount(manager, userId, movement.accountId);
    await manager.delete(SavingsMovement, payout);
  }
  await makeChange();
  // After the change, because it can also give money back to the account.
  if (movement) await checkMoney(manager, movement.accountId);
}

/**
 * After a change, undoes it if some day the account has less than nothing, or a
 * movement from before it. Returns what is left after all of them.
 */
export async function checkMoney(
  manager: EntityManager,
  id: string,
): Promise<{ hasMoney: boolean }> {
  const [found] = await manager.query<
    { startsLate: boolean; isOverdrawn: boolean; hasMoney: boolean }[]
  >(
    `WITH "days" AS (
       SELECT "date", SUM(SUM(${SIGNED})) OVER (ORDER BY "date") AS "moved"
       FROM "savings_movements" WHERE "account_id" = $1
       GROUP BY "date"
     )
     SELECT COALESCE("account"."date" > MIN("days"."date"), FALSE) AS "startsLate",
            "initial_balance" + COALESCE(MIN("moved"), 0) < 0 AS "isOverdrawn",
            "initial_balance" + COALESCE(
              (SELECT "moved" FROM "days" ORDER BY "date" DESC LIMIT 1), 0
            ) <> 0 AS "hasMoney"
     FROM "savings_accounts" "account" LEFT JOIN "days" ON TRUE
     WHERE "account"."id" = $1
     GROUP BY "account"."id"`,
    [id],
  );
  if (found?.startsLate) throw movementBeforeAccount();
  if (found?.isOverdrawn) throw insufficientSavings();
  return { hasMoney: found?.hasMoney ?? false };
}
