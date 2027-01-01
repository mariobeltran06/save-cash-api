import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { Page, PageWithTotals } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { byAmount, paginateList } from '../common/pagination/paginate-list.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import type { AccountType } from './savings-enums.js';
import { CreateSavingsAccountDto } from './dto/create-savings-account.dto.js';
import { CreateSavingsMovementDto } from './dto/create-savings-movement.dto.js';
import { ListSavingsAccountsQueryDto } from './dto/list-savings-accounts-query.dto.js';
import { paidForOf } from './dto/savings-movement-response.dto.js';
import { ListSavingsMovementsQueryDto } from './dto/list-savings-movements-query.dto.js';
import { SavingsSummaryDto } from './dto/savings-summary.dto.js';
import { UpdateSavingsAccountDto } from './dto/update-savings-account.dto.js';
import {
  SAVINGS_BANK_KEY,
  SAVINGS_INTEREST_CHECK,
  SAVINGS_OVERDRAFT_CHECK,
  SavingsAccount,
} from './savings-account.entity.js';
import {
  overdraftNotAllowed,
  paymentWithdrawal,
  savingsMovementNotFound,
} from './savings-errors.js';
import { checkAccount, lockAccount, ofKind, SIGNED } from './savings-ledger.js';
import { SavingsMovement } from './savings-movement.entity.js';

/** The fields of an account that the user can change, of both kinds. */
type AccountChanges = UpdateSavingsAccountDto & {
  type?: AccountType;
  countsInitialBalance?: boolean;
  overdraftLimit?: string | null;
};
type NewAccount = AccountChanges &
  Pick<CreateSavingsAccountDto, 'bankId' | 'name' | 'date'>;
type AccountFilters = ListSavingsAccountsQueryDto & { type?: AccountType };

export interface SavingsSums {
  balance: string;
  interestEarned: string;
}

/**
 * What savings and bank accounts share. Every query carries the owner and the
 * kind, so nobody reaches someone else's rows, or one kind through the other.
 */
@Injectable()
export abstract class AccountsService {
  /** The ones of `/bank-accounts`, and not the savings. */
  protected abstract readonly isBank: boolean;
  protected abstract notFound(): NotFoundException;

  constructor(
    @InjectRepository(SavingsAccount)
    protected readonly accounts: Repository<SavingsAccount>,
    @InjectRepository(SavingsMovement)
    private readonly movements: Repository<SavingsMovement>,
  ) {}

  async create(userId: string, body: NewAccount): Promise<SavingsAccount> {
    const id = uuidV7();
    await this.accounts
      .insert({ ...columnsOf(body), id, userId })
      .catch(rejectBrokenRule);
    return this.get(userId, id);
  }

  list(
    userId: string,
    { status, bankId, type, ...page }: AccountFilters,
  ): Promise<Page<SavingsAccount>> {
    const query = this.accounts
      .createQueryBuilder('account')
      .innerJoinAndSelect('account.bank', 'bank')
      .where({ userId, ...ofKind(this.isBank) });
    if (type) query.andWhere('account.type = :type', { type });
    if (bankId) query.andWhere('account.bankId = :bankId', { bankId });
    if (status) query.andWhere('account.status = :status', { status });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<SavingsAccount> {
    const account = await this.accounts.findOne({
      where: { id, userId, ...ofKind(this.isBank) },
      relations: { bank: true },
    });
    if (!account) throw this.notFound();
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
              "initial_balance" + "moved" AS "balance",
              "interest" AS "interestEarned"
       FROM "savings_accounts" "account"
       CROSS JOIN LATERAL (
         SELECT COALESCE(SUM(${SIGNED}), 0.00) AS "moved",
                COALESCE(SUM("amount") FILTER (WHERE "type" = 'interest'), 0.00) AS "interest"
         FROM "savings_movements"
         WHERE "account_id" = "account"."id" AND "date" <= $2::date
       ) "sums"
       WHERE "account"."id" = ANY($1::uuid[])`,
      [accounts.map(({ id }) => id), day],
    );
    return new Map(rows.map(({ id, ...sums }) => [id, sums]));
  }

  /** What the user has in each bank at the end of `day`. */
  async summarize(
    userId: string,
    day: string,
    page: PageQueryDto,
  ): Promise<PageWithTotals<SavingsSummaryDto>> {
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
       WHERE "user_id" = $1 AND ("account"."type" <> 'savings') = $3
         AND ("status" = 'active' OR "has" <> 0)
       GROUP BY "bank"."id"`,
      [userId, day, this.isBank],
    );
    const { items, meta } = paginateList(rows, page, 'banks', (row) =>
      byAmount(row.balance, row),
    );
    const data = {
      total: rows[0]?.total ?? '0.00',
      banks: items.map(({ id, name, balance }) => ({
        bank: { id, name },
        balance,
      })),
    };
    return new PageWithTotals(data, meta);
  }

  async update(
    userId: string,
    id: string,
    body: AccountChanges,
  ): Promise<SavingsAccount> {
    if (Object.values(body).some((value) => value !== undefined)) {
      await this.accounts.manager.transaction(async (manager) => {
        await this.lockOwn(manager, userId, id);
        // Only these change amounts of the past. The rest just describes it.
        const ofPast = [
          body.initialBalance,
          body.countsInitialBalance,
          body.date,
        ];
        if (ofPast.some((value) => value !== undefined)) {
          await checkRecent(manager, id);
        }
        await manager
          .update(SavingsAccount, { id }, columnsOf(body))
          .catch(rejectBrokenRule);
        await checkAccount(manager, id);
      });
    }
    return this.get(userId, id);
  }

  /** Its movements are never older than it, so its own age is enough. */
  async delete(userId: string, id: string): Promise<void> {
    await this.accounts.manager.transaction(async (manager) => {
      await this.lockOwn(manager, userId, id);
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
      await this.lockOwn(manager, userId, accountId);
      await manager.insert(SavingsMovement, {
        id,
        accountId,
        type,
        amount,
        date,
        description: description ?? null,
      });
      await checkAccount(manager, accountId);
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
      .leftJoinAndSelect('movement.investmentMovement', 'invested')
      .leftJoinAndSelect('invested.investment', 'investment')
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
      await this.lockOwn(manager, userId, accountId);
      const movement = await manager.findOneBy(SavingsMovement, {
        id,
        accountId,
      });
      if (!movement) throw savingsMovementNotFound();
      if (isPayment(movement)) throw paymentWithdrawal();
      const { affected } = await manager.delete(SavingsMovement, {
        id,
        createdAt: isRecent(),
      });
      if (!affected) throw recordLocked();
      await checkAccount(manager, accountId);
    });
  }

  private async lockOwn(
    manager: EntityManager,
    userId: string,
    id: string,
  ): Promise<void> {
    const account = { id, isBank: this.isBank };
    if (!(await lockAccount(manager, userId, account))) throw this.notFound();
  }
}

/** Whether it only changes with the expense or the payment that it paid. */
const isPayment = (movement: SavingsMovement): boolean =>
  paidForOf(movement) !== null;

/** TypeORM leaves out the undefined ones. */
const columnsOf = (body: AccountChanges) => ({
  type: body.type,
  bankId: body.bankId,
  name: body.name,
  lastFourDigits: body.lastFourDigits,
  initialBalance: body.initialBalance,
  countsInitialBalance: body.countsInitialBalance,
  overdraftLimit: body.overdraftLimit,
  interestRate: body.interestRate,
  interestPeriod: body.interestRate === null ? null : body.interestPeriod,
  date: body.date,
  status: body.status,
  description: body.description,
});

async function checkRecent(manager: EntityManager, id: string): Promise<void> {
  if (!(await manager.existsBy(SavingsAccount, { id, createdAt: isRecent() })))
    throw recordLocked();
}

function rejectBrokenRule(error: unknown): never {
  if (violates(error, SAVINGS_BANK_KEY)) {
    throw new BadRequestException('Bank not found', {
      errorCode: 'BANK_NOT_FOUND',
    });
  }
  if (violates(error, SAVINGS_OVERDRAFT_CHECK)) throw overdraftNotAllowed();
  if (violates(error, SAVINGS_INTEREST_CHECK)) {
    throw new BadRequestException('Interest rate needs an interest period', {
      errorCode: 'INTEREST_PERIOD_REQUIRED',
    });
  }
  throw error;
}
