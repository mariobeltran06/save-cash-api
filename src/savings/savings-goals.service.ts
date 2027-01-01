import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { CreateSavingsGoalDto } from './dto/create-savings-goal.dto.js';
import { ListSavingsGoalsQueryDto } from './dto/list-savings-goals-query.dto.js';
import { UpdateSavingsGoalDto } from './dto/update-savings-goal.dto.js';
import type { SavingsAccount } from './savings-account.entity.js';
import { SavingsAccountStatus, SavingsGoalStatus } from './savings-enums.js';
import {
  closedSavingsAccount,
  savingsAccountNotFound,
  savingsGoalNotFound,
  targetDatePast,
} from './savings-errors.js';
import { AccountMoney, PACE_MONTHS } from './savings-goal-progress.js';
import { SavingsGoal } from './savings-goal.entity.js';
import { lockAccount, SIGNED } from './savings-ledger.js';
import { SavingsService } from './savings.service.js';

/** Every method finds the account by its owner first. */
@Injectable()
export class SavingsGoalsService {
  constructor(
    @InjectRepository(SavingsGoal)
    private readonly goals: Repository<SavingsGoal>,
    private readonly savings: SavingsService,
  ) {}

  async create(
    userId: string,
    accountId: string,
    { name, amount, targetDate = null }: CreateSavingsGoalDto,
  ): Promise<SavingsGoal> {
    if (targetDate !== null && targetDate < today()) throw targetDatePast();
    const id = uuidV7();
    await this.goals.manager.transaction(async (manager) => {
      const account = await lockOwn(manager, userId, accountId);
      if (account.status === SavingsAccountStatus.Closed) {
        throw closedSavingsAccount();
      }
      await manager.insert(SavingsGoal, {
        id,
        accountId,
        name,
        amount,
        targetDate,
      });
    });
    return this.get(userId, accountId, id);
  }

  async list(
    userId: string,
    accountId: string,
    { status, ...page }: ListSavingsGoalsQueryDto,
  ): Promise<Page<SavingsGoal>> {
    await this.savings.get(userId, accountId);
    const query = this.goals
      .createQueryBuilder('goal')
      .where('goal.accountId = :accountId', { accountId });
    if (status === SavingsGoalStatus.Active) {
      query.andWhere('goal.completedAt IS NULL');
    } else if (status === SavingsGoalStatus.Completed) {
      query.andWhere('goal.completedAt IS NOT NULL');
    }
    return paginate(query, page, 'createdAt', 'ASC');
  }

  async get(
    userId: string,
    accountId: string,
    id: string,
  ): Promise<SavingsGoal> {
    await this.savings.get(userId, accountId);
    const goal = await this.goals.findOneBy({ id, accountId });
    if (!goal) throw savingsGoalNotFound();
    return goal;
  }

  /**
   * The money of the account at the end of `day`. It fills the active goals by
   * target date, and then the ones without a date, so no dollar counts for two.
   */
  async moneyOf(
    userId: string,
    accountId: string,
    day: string,
  ): Promise<AccountMoney> {
    const account = await this.savings.get(userId, accountId);
    const sums = await this.savings.sumsOf([account], day);
    const { manager } = this.goals;
    const [pace] = await manager.query<{ saved: string }[]>(
      `SELECT COALESCE(SUM(${SIGNED}), 0.00) AS "saved"
       FROM "savings_movements"
       WHERE "account_id" = $1 AND "type" <> 'interest' AND "date" <= $2::date
         AND "date" > $2::date - make_interval(months => $3)`,
      [accountId, day, PACE_MONTHS],
    );
    const goals = await manager.query<{ id: string; before: string }[]>(
      `SELECT "id", COALESCE(SUM("amount") OVER (
                ORDER BY "target_date" NULLS LAST, "id"
                ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
              ), 0.00) AS "before"
       FROM "savings_goals"
       WHERE "account_id" = $1 AND "completed_at" IS NULL`,
      [accountId],
    );
    return {
      account,
      balance: sums.get(accountId)?.balance ?? '0.00',
      recentlySaved: pace?.saved ?? '0.00',
      takenBefore: new Map(goals.map(({ id, before }) => [id, before])),
    };
  }

  async update(
    userId: string,
    accountId: string,
    id: string,
    { status, name, amount, targetDate }: UpdateSavingsGoalDto,
  ): Promise<SavingsGoal> {
    const changes = { name, amount, targetDate };
    const isEmpty = Object.values({ status, ...changes }).every(
      (value) => value === undefined,
    );
    if (!isEmpty) {
      await this.goals.manager.transaction(async (manager) => {
        const goal = await lockGoal(manager, userId, accountId, id);
        // The date that it already had can go by, and be sent again.
        if (
          targetDate &&
          targetDate !== goal.targetDate &&
          targetDate < today()
        ) {
          throw targetDatePast();
        }
        await manager.update(
          SavingsGoal,
          { id },
          { ...changes, ...completion(goal, status) },
        );
      });
    }
    return this.get(userId, accountId, id);
  }

  async delete(userId: string, accountId: string, id: string): Promise<void> {
    await this.goals.manager.transaction(async (manager) => {
      await lockGoal(manager, userId, accountId, id);
      await manager.delete(SavingsGoal, { id });
    });
  }
}

async function lockOwn(
  manager: EntityManager,
  userId: string,
  accountId: string,
): Promise<SavingsAccount> {
  const account = await lockAccount(manager, userId, {
    id: accountId,
    isBank: false,
  });
  if (!account) throw savingsAccountNotFound();
  return account;
}

/** The goal, if it can still change: one completed long ago is history. */
async function lockGoal(
  manager: EntityManager,
  userId: string,
  accountId: string,
  id: string,
): Promise<SavingsGoal> {
  await lockOwn(manager, userId, accountId);
  const goal = await manager.findOneBy(SavingsGoal, { id, accountId });
  if (!goal) throw savingsGoalNotFound();
  if (
    goal.completedAt &&
    !(await manager.existsBy(SavingsGoal, { id, completedAt: isRecent() }))
  ) {
    throw recordLocked();
  }
  return goal;
}

/** By the database's clock, as `isRecent`. Completing it again keeps its day. */
function completion(goal: SavingsGoal, status?: SavingsGoalStatus) {
  if (status === SavingsGoalStatus.Active) return { completedAt: null };
  return status === SavingsGoalStatus.Completed && !goal.completedAt
    ? { completedAt: () => 'now()' }
    : {};
}
