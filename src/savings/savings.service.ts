import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { CreateSavingsAccountDto } from './dto/create-savings-account.dto.js';
import { CreateSavingsMovementDto } from './dto/create-savings-movement.dto.js';
import { ListSavingsAccountsQueryDto } from './dto/list-savings-accounts-query.dto.js';
import { ListSavingsMovementsQueryDto } from './dto/list-savings-movements-query.dto.js';
import { SavingsSummaryDto } from './dto/savings-summary.dto.js';
import { UpdateSavingsAccountDto } from './dto/update-savings-account.dto.js';
import {
  SAVINGS_BANK_KEY,
  SAVINGS_INTEREST_CHECK,
  SavingsAccount,
} from './savings-account.entity.js';
import { SavingsMovement } from './savings-movement.entity.js';

export const savingsAccountNotFound = (): NotFoundException =>
  new NotFoundException('Savings account not found');

export const savingsMovementNotFound = (): NotFoundException =>
  new NotFoundException('Movement not found');

export interface SavingsSums {
  balance: string;
  interestEarned: string;
}

/** What a movement adds to its account. */
const SIGNED = `CASE "type" WHEN 'withdrawal' THEN -"amount" ELSE "amount" END`;

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class SavingsService {
  constructor(
    @InjectRepository(SavingsAccount)
    private readonly accounts: Repository<SavingsAccount>,
    @InjectRepository(SavingsMovement)
    private readonly movements: Repository<SavingsMovement>,
  ) {}

  async create(
    userId: string,
    body: CreateSavingsAccountDto,
  ): Promise<SavingsAccount> {
    const id = uuidV7();
    await this.accounts
      .insert({ ...columnsOf(body), id, userId })
      .catch(rejectBrokenRule);
    return this.get(userId, id);
  }

  list(
    userId: string,
    { status, bankId, ...page }: ListSavingsAccountsQueryDto,
  ): Promise<Page<SavingsAccount>> {
    const query = this.accounts
      .createQueryBuilder('account')
      .innerJoinAndSelect('account.bank', 'bank')
      .where('account.userId = :userId', { userId });
    if (bankId) query.andWhere('account.bankId = :bankId', { bankId });
    if (status) query.andWhere('account.status = :status', { status });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<SavingsAccount> {
    const account = await this.accounts.findOne({
      where: { id, userId },
      relations: { bank: true },
    });
    if (!account) throw savingsAccountNotFound();
    return account;
  }

  /** What each account has at the end of `day`, by its id. */
  async sumsOf(
    accounts: SavingsAccount[],
    day: string,
  ): Promise<Map<string, SavingsSums>> {
    const rows = await this.accounts.manager.query<
      (SavingsSums & { id: string })[]
    >(
      `SELECT "account"."id",
              "initial_balance" + COALESCE(SUM(${SIGNED}), 0.00) AS "balance",
              COALESCE(SUM("amount") FILTER (WHERE "type" = 'interest'), 0.00) AS "interestEarned"
       FROM "savings_accounts" "account"
       LEFT JOIN "savings_movements" "movement"
         ON "account_id" = "account"."id" AND "movement"."date" <= $2::date
       WHERE "account"."id" = ANY($1::uuid[])
       GROUP BY "account"."id"`,
      [accounts.map(({ id }) => id), day],
    );
    return new Map(rows.map(({ id, ...sums }) => [id, sums]));
  }

  /** What the user has in each bank at the end of `day`, without the closed. */
  async summarize(userId: string, day: string): Promise<SavingsSummaryDto> {
    const rows = await this.accounts.manager.query<
      { id: string; name: string; balance: string; total: string }[]
    >(
      `SELECT "bank"."id", "bank"."name", SUM("has") AS "balance",
              SUM(SUM("has")) OVER () AS "total"
       FROM "savings_accounts" "account"
       JOIN "banks" "bank" ON "bank"."id" = "bank_id"
       CROSS JOIN LATERAL (
         SELECT "initial_balance" + COALESCE(SUM(${SIGNED}), 0.00) AS "has"
         FROM "savings_movements"
         WHERE "account_id" = "account"."id" AND "date" <= $2::date
       ) "sums"
       WHERE "user_id" = $1 AND "status" = 'active'
       GROUP BY "bank"."id"
       ORDER BY "balance" DESC, "bank"."name"`,
      [userId, day],
    );
    return {
      total: rows[0]?.total ?? '0.00',
      banks: rows.map(({ id, name, balance }) => ({
        bank: { id, name },
        balance,
      })),
    };
  }

  async update(
    userId: string,
    id: string,
    body: UpdateSavingsAccountDto,
  ): Promise<SavingsAccount> {
    if (Object.values(body).some((value) => value !== undefined)) {
      await this.accounts.manager.transaction(async (manager) => {
        await lockAccount(manager, userId, id);
        // Only these two are amounts of the past. The rest just describes it.
        if (body.initialBalance !== undefined || body.date !== undefined) {
          await checkRecent(manager, id);
        }
        await manager
          .update(SavingsAccount, { id }, columnsOf(body))
          .catch(rejectBrokenRule);
        await checkMoney(manager, id);
      });
    }
    return this.get(userId, id);
  }

  /** Its movements are never older than it, so its own age is enough. */
  async delete(userId: string, id: string): Promise<void> {
    await this.accounts.manager.transaction(async (manager) => {
      await lockAccount(manager, userId, id);
      await checkRecent(manager, id);
      await manager.delete(SavingsAccount, { id });
    });
  }

  async addMovement(
    userId: string,
    accountId: string,
    { type, amount, date, description }: CreateSavingsMovementDto,
  ): Promise<SavingsMovement> {
    const id = uuidV7();
    await this.accounts.manager.transaction(async (manager) => {
      await lockAccount(manager, userId, accountId);
      await manager.insert(SavingsMovement, {
        id,
        accountId,
        type,
        amount,
        date,
        description: description ?? null,
      });
      await checkMoney(manager, accountId);
    });
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    const movement = await this.movements.findOneBy({ id });
    if (!movement) throw savingsMovementNotFound();
    return movement;
  }

  async listMovements(
    userId: string,
    accountId: string,
    { type, ...page }: ListSavingsMovementsQueryDto,
  ): Promise<Page<SavingsMovement>> {
    await this.get(userId, accountId);
    const query = this.movements
      .createQueryBuilder('movement')
      .where('movement.accountId = :accountId', { accountId });
    if (type) query.andWhere('movement.type = :type', { type });
    return paginate(query, page, 'date');
  }

  async deleteMovement(
    userId: string,
    accountId: string,
    id: string,
  ): Promise<void> {
    await this.accounts.manager.transaction(async (manager) => {
      await lockAccount(manager, userId, accountId);
      const { affected } = await manager.delete(SavingsMovement, {
        id,
        accountId,
        createdAt: isRecent(),
      });
      if (!affected) {
        throw (await manager.existsBy(SavingsMovement, { id, accountId }))
          ? recordLocked()
          : savingsMovementNotFound();
      }
      await checkMoney(manager, accountId);
    });
  }
}

/** TypeORM leaves out the undefined ones. */
const columnsOf = (body: UpdateSavingsAccountDto) => ({
  bankId: body.bankId,
  name: body.name,
  lastFourDigits: body.lastFourDigits,
  initialBalance: body.initialBalance,
  interestRate: body.interestRate,
  interestPeriod: body.interestRate === null ? null : body.interestPeriod,
  goalAmount: body.goalAmount,
  date: body.date,
  status: body.status,
  description: body.description,
});

/** Until the end, no other request can move money in the account. */
async function lockAccount(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<void> {
  const account = await manager.findOne(SavingsAccount, {
    select: { id: true },
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!account) throw savingsAccountNotFound();
}

async function checkRecent(manager: EntityManager, id: string): Promise<void> {
  if (!(await manager.existsBy(SavingsAccount, { id, createdAt: isRecent() })))
    throw recordLocked();
}

/** After a change, undoes it if the account makes no sense any more. */
async function checkMoney(manager: EntityManager, id: string): Promise<void> {
  const [broken] = await manager.query<
    { startsLate: boolean; isOverdrawn: boolean; isClosedWithMoney: boolean }[]
  >(
    `WITH "days" AS (
       SELECT "date", SUM(SUM(${SIGNED})) OVER (ORDER BY "date") AS "moved"
       FROM "savings_movements" WHERE "account_id" = $1
       GROUP BY "date"
     )
     SELECT COALESCE("account"."date" > MIN("days"."date"), FALSE) AS "startsLate",
            "initial_balance" + COALESCE(MIN("moved"), 0) < 0 AS "isOverdrawn",
            "status" = 'closed' AND "initial_balance" + COALESCE(
              (SELECT "moved" FROM "days" ORDER BY "date" DESC LIMIT 1), 0
            ) <> 0 AS "isClosedWithMoney"
     FROM "savings_accounts" "account" LEFT JOIN "days" ON TRUE
     WHERE "account"."id" = $1
     GROUP BY "account"."id"`,
    [id],
  );
  if (broken?.startsLate) {
    throw new BadRequestException('A movement is before the account', {
      errorCode: 'MOVEMENT_BEFORE_ACCOUNT',
    });
  }
  if (broken?.isOverdrawn) {
    throw new BadRequestException('The account would not have enough money', {
      errorCode: 'INSUFFICIENT_SAVINGS',
    });
  }
  if (broken?.isClosedWithMoney) {
    throw new ConflictException('A closed account cannot have money', {
      errorCode: 'CLOSED_ACCOUNT_WITH_MONEY',
    });
  }
}

function rejectBrokenRule(error: unknown): never {
  if (violates(error, SAVINGS_BANK_KEY)) {
    throw new BadRequestException('Bank not found', {
      errorCode: 'BANK_NOT_FOUND',
    });
  }
  if (violates(error, SAVINGS_INTEREST_CHECK)) {
    throw new BadRequestException('Interest rate needs an interest period', {
      errorCode: 'INTEREST_PERIOD_REQUIRED',
    });
  }
  throw error;
}
