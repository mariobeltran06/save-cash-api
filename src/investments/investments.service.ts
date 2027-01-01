import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { toCents, withCents } from '../common/money.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { today } from '../common/today.js';
import {
  accountAfter,
  type AccountChoice,
  changeAccountsOf,
  payFromSavings,
  payingAccountOf,
  removeMovement,
  setMovement,
} from '../savings/savings-ledger.js';
import { SavingsMovementType } from '../savings/savings-enums.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import {
  CreateContributionDto,
  CreateWithdrawalDto,
} from './dto/create-investment-movement.dto.js';
import { CreateInvestmentDto } from './dto/create-investment.dto.js';
import { InvestmentMovementResponseDto } from './dto/investment-movement-response.dto.js';
import { InvestmentResponseDto } from './dto/investment-response.dto.js';
import {
  ListInvestmentMovementsQueryDto,
  ListInvestmentsQueryDto,
} from './dto/list-investments-query.dto.js';
import { UpdateInvestmentDto } from './dto/update-investment.dto.js';
import {
  InvestmentMovementType,
  InvestmentStatus,
} from './investment-enums.js';
import { replay } from './investment-ledger.js';
import { InvestmentMovement } from './investment-movement.entity.js';
import { Investment } from './investment.entity.js';

export const investmentNotFound = (): NotFoundException =>
  new NotFoundException('Investment not found');
export const investmentMovementNotFound = (): NotFoundException =>
  new NotFoundException('Movement not found');

const IS_CLOSED = `EXISTS (
  SELECT FROM "investment_movements" "last"
  WHERE "last"."investment_id" = investment.id
    AND "last"."type" = 'withdrawal' AND "last"."amount" = "last"."total_value"
)`;

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class InvestmentsService {
  constructor(
    @InjectRepository(Investment)
    private readonly investments: Repository<Investment>,
    private readonly attachments: AttachmentsService,
  ) {}

  async create(
    userId: string,
    {
      name,
      amount,
      date,
      isPreexisting,
      description,
      ...choice
    }: CreateInvestmentDto,
  ): Promise<InvestmentResponseDto> {
    checkNotFuture(date);
    const id = uuidV7();
    await this.investments.manager.transaction(async (manager) => {
      await manager.insert(Investment, {
        id,
        userId,
        name,
        description: description ?? null,
        date,
        isPreexisting,
      });
      const movementId = uuidV7();
      await manager.insert(InvestmentMovement, {
        id: movementId,
        investmentId: id,
        type: InvestmentMovementType.Contribution,
        isOpening: true,
        amount,
        date,
      });
      await payOpening(manager, id, movementId, choice);
    });
    return this.get(userId, id);
  }

  async list(
    userId: string,
    { status, ...page }: ListInvestmentsQueryDto,
  ): Promise<Page<InvestmentResponseDto>> {
    const query = this.investments
      .createQueryBuilder('investment')
      .where('investment.userId = :userId', { userId });
    if (status) {
      const isClosed = status === InvestmentStatus.Closed;
      query.andWhere(isClosed ? IS_CLOSED : `NOT ${IS_CLOSED}`);
    }
    const found = await paginate(query, page, 'date');
    const movements = await movementsOf(
      this.investments.manager,
      found.items.map(({ id }) => id),
    );
    return found.map((investment) =>
      InvestmentResponseDto.from(
        investment,
        movements.filter(({ investmentId }) => investmentId === investment.id),
      ),
    );
  }

  async get(userId: string, id: string): Promise<InvestmentResponseDto> {
    const investment = await this.investments.findOneBy({ id, userId });
    if (!investment) throw investmentNotFound();
    return InvestmentResponseDto.from(
      investment,
      await movementsOf(this.investments.manager, [id]),
    );
  }

  /** The name and the description at any age: they change no amount. */
  async update(
    userId: string,
    id: string,
    {
      name,
      description,
      amount,
      date,
      isPreexisting,
      ...choice
    }: UpdateInvestmentDto,
  ): Promise<InvestmentResponseDto> {
    const isSet = (value: unknown) => value !== undefined;
    const changesMoney = [
      amount,
      date,
      isPreexisting,
      choice.savingsAccountId,
      choice.bankAccountId,
    ].some(isSet);
    if (date !== undefined) checkNotFuture(date);
    if (changesMoney || isSet(name) || isSet(description)) {
      await this.investments.manager.transaction(async (manager) => {
        await lockOwn(manager, userId, id);
        if (changesMoney) await checkRecent(manager, id);
        // TypeORM leaves out the undefined ones.
        await manager.update(
          Investment,
          { id },
          { name, description, date, isPreexisting },
        );
        if (!changesMoney) return;
        const opening = await manager.findOneByOrFail(InvestmentMovement, {
          investmentId: id,
          isOpening: true,
        });
        if (isSet(amount) || isSet(date)) {
          await manager.update(
            InvestmentMovement,
            { id: opening.id },
            { amount, date },
          );
        }
        await payOpening(manager, id, opening.id, choice);
        await checkLedger(manager, id);
      });
    }
    return this.get(userId, id);
  }

  /** Its movements are never older than it, so its own age is enough. */
  async delete(userId: string, id: string): Promise<void> {
    await this.investments.manager.transaction(async (manager) => {
      await lockOwn(manager, userId, id);
      await checkRecent(manager, id);
      await changeAccountsOf(
        manager,
        { investmentMovement: { investmentId: id } },
        async () => {
          await manager.delete(Investment, { id });
        },
      );
    });
    // The movements in the accounts can have a receipt.
    await this.attachments.purge();
  }

  /** At any age, as the withdrawals: an investment can last for years. */
  contribute(
    userId: string,
    id: string,
    { amount, date, description, ...choice }: CreateContributionDto,
  ): Promise<InvestmentMovementResponseDto> {
    return this.addMovement(userId, id, choice, {
      type: InvestmentMovementType.Contribution,
      amount,
      totalValue: null,
      date,
      description: description ?? null,
    });
  }

  async withdraw(
    userId: string,
    id: string,
    { totalValue, amount, date, description, ...choice }: CreateWithdrawalDto,
  ): Promise<InvestmentMovementResponseDto> {
    const taken = amount ?? totalValue;
    if (toCents(withCents(taken)) > toCents(withCents(totalValue))) {
      throw withdrawalExceedsValue();
    }
    return this.addMovement(userId, id, choice, {
      type: InvestmentMovementType.Withdrawal,
      amount: taken,
      totalValue,
      date,
      description: description ?? null,
    });
  }

  async listMovements(
    userId: string,
    investmentId: string,
    { type, ...page }: ListInvestmentMovementsQueryDto,
  ): Promise<Page<InvestmentMovementResponseDto>> {
    await this.get(userId, investmentId);
    const { manager } = this.investments;
    const query = manager
      .createQueryBuilder(InvestmentMovement, 'movement')
      .leftJoinAndSelect('movement.savingsMovement', 'savings')
      .leftJoinAndSelect('savings.account', 'account')
      .where('movement.investmentId = :investmentId', { investmentId });
    if (type) query.andWhere('movement.type = :type', { type });
    const found = await paginate(query, page, 'date');
    // The gain of each one depends on all the ones before it.
    const { steps } = replay(await movementsOf(manager, [investmentId]));
    return found.map((movement) => toResponse(movement, steps));
  }

  async deleteMovement(
    userId: string,
    investmentId: string,
    id: string,
  ): Promise<void> {
    await this.investments.manager.transaction(async (manager) => {
      await lockOwn(manager, userId, investmentId);
      const movement = await manager.findOneBy(InvestmentMovement, {
        id,
        investmentId,
      });
      if (!movement) throw investmentMovementNotFound();
      if (movement.isOpening) throw openingContribution();
      await changeAccountsOf(
        manager,
        { investmentMovementId: id },
        async () => {
          const { affected } = await manager.delete(InvestmentMovement, {
            id,
            createdAt: isRecent(),
          });
          if (!affected) throw recordLocked();
        },
      );
    });
    await this.attachments.purge();
  }

  private async addMovement(
    userId: string,
    investmentId: string,
    choice: AccountChoice,
    movement: Pick<
      InvestmentMovement,
      'type' | 'amount' | 'totalValue' | 'date' | 'description'
    >,
  ): Promise<InvestmentMovementResponseDto> {
    const { type, amount, date, description } = movement;
    checkNotFuture(date);
    const account = payingAccountOf(choice);
    const id = uuidV7();
    const { manager: db } = this.investments;
    await db.transaction(async (manager) => {
      await lockOwn(manager, userId, investmentId);
      await manager.insert(InvestmentMovement, {
        ...movement,
        id,
        investmentId,
      });
      await checkLedger(manager, investmentId);
      // Nothing reaches the account in a total loss.
      if (!account || toCents(withCents(amount)) === 0n) return;
      await setMovement(
        manager,
        userId,
        account,
        { investmentMovementId: id },
        {
          type:
            type === InvestmentMovementType.Contribution
              ? SavingsMovementType.Withdrawal
              : SavingsMovementType.Deposit,
          amount,
          date,
          description,
        },
      );
    });
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    const movements = await movementsOf(db, [investmentId]);
    const added = movements.find((other) => other.id === id);
    if (!added) throw investmentMovementNotFound();
    return toResponse(added, replay(movements).steps);
  }
}

function toResponse(
  movement: InvestmentMovement,
  steps: ReturnType<typeof replay>['steps'],
): InvestmentMovementResponseDto {
  const step = steps.get(movement.id);
  // Deleted or added by another request between the two queries.
  if (!step) throw investmentMovementNotFound();
  return InvestmentMovementResponseDto.from(movement, step);
}

/** In the order of the ledger. */
const movementsOf = (
  manager: EntityManager,
  investmentIds: string[],
): Promise<InvestmentMovement[]> =>
  manager.find(InvestmentMovement, {
    where: { investmentId: In(investmentIds) },
    relations: { savingsMovement: { account: true } },
    order: { date: 'ASC', id: 'ASC' },
  });

async function lockOwn(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<void> {
  const investment = await manager.findOne(Investment, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!investment) throw investmentNotFound();
}

async function checkRecent(manager: EntityManager, id: string): Promise<void> {
  if (!(await manager.existsBy(Investment, { id, createdAt: isRecent() })))
    throw recordLocked();
}

/**
 * After a change, makes the withdrawal that paid for the opening match it. With
 * no account in the change it keeps the one that it had, if there was one.
 */
async function payOpening(
  manager: EntityManager,
  id: string,
  movementId: string,
  choice: AccountChoice,
): Promise<void> {
  const paid = { investmentMovementId: movementId };
  const account = await accountAfter(manager, paid, choice);
  if (!account) return removeMovement(manager, paid);
  const { userId, isPreexisting } = await manager.findOneByOrFail(Investment, {
    id,
  });
  // That money was already out of the user's accounts.
  if (isPreexisting) throw invalidInvestmentSource();
  const opening = await manager.findOneByOrFail(InvestmentMovement, {
    id: movementId,
  });
  await payFromSavings(manager, userId, account, paid, opening);
}

/** After a change, undoes it if the movements don't make sense any more. */
async function checkLedger(manager: EntityManager, id: string): Promise<void> {
  const movements = await manager.find(InvestmentMovement, {
    where: { investmentId: id },
    order: { date: 'ASC', id: 'ASC' },
  });
  if (!movements[0]?.isOpening) throw invalidInvestmentDate();
  if (replay(movements).continuesAfterClosing) throw investmentClosed();
}

function checkNotFuture(date: string): void {
  if (date > today()) throw invalidInvestmentDate();
}

const invalidInvestmentDate = () =>
  new BadRequestException('Date is before the investment or after today', {
    errorCode: 'INVALID_INVESTMENT_DATE',
  });

const withdrawalExceedsValue = () =>
  new BadRequestException('The withdrawal is more than the total value', {
    errorCode: 'WITHDRAWAL_EXCEEDS_VALUE',
  });

const invalidInvestmentSource = () =>
  new BadRequestException('This investment was not opened from an account', {
    errorCode: 'INVALID_INVESTMENT_SOURCE',
  });

const investmentClosed = () =>
  new ConflictException('Everything was already withdrawn by that date', {
    errorCode: 'INVESTMENT_CLOSED',
  });

const openingContribution = () =>
  new ConflictException('This contribution changes only with its investment', {
    errorCode: 'OPENING_CONTRIBUTION',
  });
