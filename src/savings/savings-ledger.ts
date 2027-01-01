import { EntityManager, FindOptionsWhere, Not } from 'typeorm';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { SavingsAccount } from './savings-account.entity.js';
import {
  AccountType,
  SavingsAccountStatus,
  SavingsMovementType,
} from './savings-enums.js';
import {
  closedAccountWithMoney,
  insufficientFunds,
  insufficientSavings,
  movementBeforeAccount,
  payingAccountNotFound,
  twoAccounts,
} from './savings-errors.js';
import { PACE_MONTHS } from './savings-growth.js';
import { SavingsMovement } from './savings-movement.entity.js';

/** What a movement adds to its account. */
export const SIGNED = `CASE "type" WHEN 'withdrawal' THEN -"amount" ELSE "amount" END`;

/**
 * For the pace of each account, by its id: deposits less withdrawals of the last
 * `PACE_MONTHS`. Without the interest, nor what moves once and not each month:
 * the money of a term deposit, what opened an investment or came out of one.
 */
export async function findRecentlySaved(
  manager: EntityManager,
  accountIds: string[],
  day: string,
): Promise<Map<string, string>> {
  const rows = await manager.query<{ id: string; saved: string }[]>(
    `SELECT "account_id" AS "id", SUM(${SIGNED}) AS "saved"
     FROM "savings_movements" "movement"
     WHERE "account_id" = ANY($1::uuid[]) AND "type" <> 'interest'
       AND "date" <= $2::date
       AND "date" > $2::date - make_interval(months => $3)
       AND "term_deposit_id" IS NULL AND "term_deposit_payout_id" IS NULL
       AND NOT EXISTS (
         SELECT FROM "investment_movements" "invested"
         WHERE "invested"."id" = "movement"."investment_movement_id"
           AND ("invested"."is_opening" OR "invested"."type" = 'withdrawal')
       )
     GROUP BY "account_id"`,
    [accountIds, day, PACE_MONTHS],
  );
  return new Map(rows.map(({ id, saved }) => [id, saved]));
}

/** What a movement is for: an expense or income, or a payment of a debt. */
export type PaidFromSavings =
  | { transactionId: string }
  | { loanMovementId: string }
  | { bankCreditPaymentId: string }
  | { creditCardPaymentId: string }
  | { pawnPaymentId: string }
  | { termDepositId: string }
  | { investmentMovementId: string };

/** The account that the user chose, by the field that it came in. */
export interface PayingAccount {
  id: string;
  /** One of `/bank-accounts`, and not of savings. */
  isBank: boolean;
}

/** In the body of what is paid or received. */
export interface AccountChoice {
  savingsAccountId?: string | null;
  bankAccountId?: string | null;
}

/** For a query of accounts: the ones of `/bank-accounts`, or only the savings. */
export const ofKind = (isBank: boolean) =>
  ({
    type: isBank ? Not(AccountType.Savings) : AccountType.Savings,
  }) satisfies FindOptionsWhere<SavingsAccount>;

export const isBankAccount = ({
  type,
}: Pick<SavingsAccount, 'type'>): boolean => type !== AccountType.Savings;

export function payingAccountOf({
  savingsAccountId,
  bankAccountId,
}: AccountChoice): PayingAccount | null {
  if (savingsAccountId && bankAccountId) throw twoAccounts();
  if (bankAccountId) return { id: bankAccountId, isBank: true };
  return savingsAccountId ? { id: savingsAccountId, isBank: false } : null;
}

/**
 * The account after a change: without a new one it keeps the one that it had,
 * unless the field of that kind is null.
 */
export async function accountAfter(
  manager: EntityManager,
  paid: PaidFromSavings,
  choice: AccountChoice,
): Promise<PayingAccount | null> {
  const chosen = payingAccountOf(choice);
  if (chosen) return chosen;
  const old = await manager.findOne(SavingsMovement, {
    where: paid,
    relations: { account: true },
  });
  if (!old) return null;
  const isBank = isBankAccount(old.account);
  const field = isBank ? choice.bankAccountId : choice.savingsAccountId;
  return field === null ? null : { id: old.accountId, isBank };
}

/** Until the end, no other request can take money from the account. */
export const lockAccount = (
  manager: EntityManager,
  userId: string,
  { id, isBank }: PayingAccount,
): Promise<SavingsAccount | null> =>
  manager.findOne(SavingsAccount, {
    where: { id, userId, ...ofKind(isBank) },
    lock: { mode: 'pessimistic_write' },
  });

type Money = Pick<SavingsMovement, 'amount' | 'date'> & {
  description?: string | null;
};

/**
 * Records what was paid as a withdrawal, in place of the one that it had. The
 * withdrawal goes away with the payment, by the foreign key, and that gives the
 * money back to the account. Lock what is paid first, and then call this.
 */
export const payFromSavings = (
  manager: EntityManager,
  userId: string,
  account: PayingAccount,
  paid: PaidFromSavings,
  money: Money,
): Promise<void> =>
  setMovement(manager, userId, account, paid, {
    ...money,
    type: SavingsMovementType.Withdrawal,
  });

/**
 * The same for an income, or what an investment gave back, which are deposits. Taking a deposit out of its
 * account throws if the money was spent, so don't leave it to the foreign key.
 */
export async function setMovement(
  manager: EntityManager,
  userId: string,
  account: PayingAccount,
  paid: PaidFromSavings,
  { type, amount, date, description }: Money & Pick<SavingsMovement, 'type'>,
): Promise<void> {
  const old = await lockOld(manager, paid);
  const locked = await lockAccount(manager, userId, account);
  const isOpen = locked?.status === SavingsAccountStatus.Active;
  if (!locked || (!isOpen && old?.accountId !== account.id)) {
    throw payingAccountNotFound(account);
  }
  const movement = {
    accountId: account.id,
    type,
    amount,
    date,
    description: description ?? null,
  };
  if (old) {
    await manager.update(SavingsMovement, { id: old.id }, movement);
  } else {
    await manager.insert(SavingsMovement, {
      ...movement,
      ...paid,
      id: uuidV7(),
    });
  }
  // Only a payment that gets smaller can leave money in one that is closed.
  const isDeposit = type === SavingsMovementType.Deposit;
  await (isDeposit ? checkAccount : checkMoney)(manager, account.id);
  if (old && old.accountId !== account.id) {
    await checkMoney(manager, old.accountId);
  }
}

/** Takes the movement of something out of its account, if it had one. */
export async function removeMovement(
  manager: EntityManager,
  paid: PaidFromSavings,
): Promise<void> {
  const old = await lockOld(manager, paid);
  if (!old) return;
  await manager.delete(SavingsMovement, { id: old.id });
  await checkMoney(manager, old.accountId);
}

/** The movement that something had, with its account locked. */
async function lockOld(
  manager: EntityManager,
  paid: PaidFromSavings,
): Promise<SavingsMovement | null> {
  const old = await manager.findOneBy(SavingsMovement, paid);
  if (old) await lockById(manager, old.accountId);
  return old;
}

const lockById = (manager: EntityManager, id: string) =>
  manager.findOne(SavingsAccount, {
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });

/**
 * Records what a term deposit gave back as a deposit in the account. Lock the
 * term deposit first, and then call this.
 */
export async function payIntoSavings(
  manager: EntityManager,
  userId: string,
  account: PayingAccount,
  termDepositId: string,
  deposit: Pick<SavingsMovement, 'amount' | 'date' | 'description'>,
): Promise<void> {
  const locked = await lockAccount(manager, userId, account);
  if (locked?.status !== SavingsAccountStatus.Active) {
    throw payingAccountNotFound(account);
  }
  await manager.insert(SavingsMovement, {
    ...deposit,
    id: uuidV7(),
    accountId: account.id,
    type: SavingsMovementType.Deposit,
    termDepositPayoutId: termDepositId,
  });
  await checkMoney(manager, account.id);
}

/**
 * Takes that money out of the account again, and then makes the change. Throws
 * if it was spent.
 */
export async function undoPayIntoSavings(
  manager: EntityManager,
  termDepositId: string,
  makeChange: () => Promise<void>,
): Promise<void> {
  const payout = { termDepositPayoutId: termDepositId };
  const movement = await manager.findOneBy(SavingsMovement, payout);
  if (movement) {
    await lockById(manager, movement.accountId);
    await manager.delete(SavingsMovement, payout);
  }
  await makeChange();
  // After the change, because it can also give money back to the account.
  if (movement) await checkMoney(manager, movement.accountId);
}

/**
 * Makes a change that deletes those movements by the foreign key, and undoes it
 * if it takes money that was spent out of an account.
 */
export async function changeAccountsOf(
  manager: EntityManager,
  where: FindOptionsWhere<SavingsMovement>,
  makeChange: () => Promise<void>,
): Promise<void> {
  const movements = await manager.findBy(SavingsMovement, where);
  // Always in the same order, so that two requests don't block each other.
  const ids = [...new Set(movements.map(({ accountId }) => accountId))].sort();
  for (const id of ids) await lockById(manager, id);
  await makeChange();
  for (const id of ids) await checkMoney(manager, id);
}

/**
 * After a change of the user in the account itself. Only a payment that is
 * deleted can give money back to one that is closed.
 */
export async function checkAccount(
  manager: EntityManager,
  id: string,
): Promise<void> {
  const { hasMoney } = await checkMoney(manager, id);
  const status = SavingsAccountStatus.Closed;
  if (hasMoney && (await manager.existsBy(SavingsAccount, { id, status }))) {
    throw closedAccountWithMoney();
  }
}

/**
 * After a change, undoes it if some day the account has less than nothing, or
 * than its overdraft, or a movement from before it. Returns what is left after all of them.
 */
export async function checkMoney(
  manager: EntityManager,
  id: string,
): Promise<{ hasMoney: boolean }> {
  const [found] = await manager.query<
    {
      startsLate: boolean;
      isOverdrawn: boolean;
      hasMoney: boolean;
      isBank: boolean;
    }[]
  >(
    `WITH "days" AS (
       SELECT "date", SUM(SUM(${SIGNED})) OVER (ORDER BY "date") AS "moved"
       FROM "savings_movements" WHERE "account_id" = $1
       GROUP BY "date"
     ), "sums" AS (
       SELECT MIN("date") AS "first", COALESCE(MIN("moved"), 0) AS "lowest",
              COALESCE((ARRAY_AGG("moved" ORDER BY "date" DESC))[1], 0) AS "last"
       FROM "days"
     )
     SELECT COALESCE("date" > "first", FALSE) AS "startsLate",
            "initial_balance" + "lowest" < -COALESCE("overdraft_limit", 0)
              -- One that is closed can't owe, even if it could before.
              OR ("status" = 'closed' AND "initial_balance" + "last" < 0) AS "isOverdrawn",
            "initial_balance" + "last" <> 0 AS "hasMoney",
            "type" <> 'savings' AS "isBank"
     FROM "savings_accounts" CROSS JOIN "sums"
     WHERE "id" = $1`,
    [id],
  );
  if (found?.startsLate) throw movementBeforeAccount();
  if (found?.isOverdrawn) {
    throw found.isBank ? insufficientFunds() : insufficientSavings();
  }
  return { hasMoney: found?.hasMoney ?? false };
}
