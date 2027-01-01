import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { DepositTermUnit, TermDepositStatus } from './deposit-enums.js';
import { dueDateOf, maturityAmount, statusOn } from './deposit-terms.js';
import { CreateTermDepositDto } from './dto/create-term-deposit.dto.js';
import { ListTermDepositsQueryDto } from './dto/list-term-deposits-query.dto.js';
import { UpdateTermDepositDto } from './dto/update-term-deposit.dto.js';
import { WithdrawTermDepositDto } from './dto/withdraw-term-deposit.dto.js';
import { DEPOSIT_BANK_KEY, TermDeposit } from './term-deposit.entity.js';

export const termDepositNotFound = (): NotFoundException =>
  new NotFoundException('Term deposit not found');

const invalidTerm = () =>
  new BadRequestException('The term is too long', {
    errorCode: 'INVALID_TERM',
  });

const STATUS_FILTERS: Record<TermDepositStatus, string> = {
  [TermDepositStatus.Active]:
    'deposit.withdrawnOn IS NULL AND deposit.dueDate > :today',
  [TermDepositStatus.Matured]:
    'deposit.withdrawnOn IS NULL AND deposit.dueDate <= :today',
  [TermDepositStatus.Withdrawn]: 'deposit.withdrawnOn IS NOT NULL',
};

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class TermDepositsService {
  constructor(
    @InjectRepository(TermDeposit)
    private readonly deposits: Repository<TermDeposit>,
  ) {}

  async create(
    userId: string,
    body: CreateTermDepositDto,
  ): Promise<TermDeposit> {
    const id = uuidV7();
    const { date, term, termUnit = DepositTermUnit.Days } = body;
    const dueDate = dueDateOf({ date, term, termUnit });
    if (dueDate === null) throw invalidTerm();
    await this.deposits
      .insert({ ...columnsOf(body), id, userId, dueDate })
      .catch(rejectUnknownBank);
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  list(
    userId: string,
    { status, bankId, ...page }: ListTermDepositsQueryDto,
  ): Promise<Page<TermDeposit>> {
    const query = this.deposits
      .createQueryBuilder('deposit')
      .innerJoinAndSelect('deposit.bank', 'bank')
      .where('deposit.userId = :userId', { userId });
    if (bankId) query.andWhere('deposit.bankId = :bankId', { bankId });
    if (status) query.andWhere(STATUS_FILTERS[status], { today: today() });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<TermDeposit> {
    const deposit = await this.deposits.findOne({
      where: { id, userId },
      relations: { bank: true },
    });
    if (!deposit) throw termDepositNotFound();
    return deposit;
  }

  /** The ones that are in a bank at the end of `day`. */
  findHeld(userId: string, day: string): Promise<TermDeposit[]> {
    return this.deposits.find({
      where: { userId, withdrawnOn: IsNull(), date: LessThanOrEqual(day) },
      relations: { bank: true },
    });
  }

  async update(
    userId: string,
    id: string,
    body: UpdateTermDepositDto,
  ): Promise<TermDeposit> {
    if (Object.values(body).some((value) => value !== undefined)) {
      await this.deposits.manager.transaction(async (manager) => {
        const deposit = await lockOwn(manager, userId, id);
        if (deposit.withdrawnOn !== null) throw depositWithdrawn();
        await checkRecent(manager, id);
        const dueDate = dueDateOf({
          date: body.date ?? deposit.date,
          term: body.term ?? deposit.term,
          termUnit: body.termUnit ?? deposit.termUnit,
        });
        if (dueDate === null) throw invalidTerm();
        await manager
          .update(TermDeposit, { id }, { ...columnsOf(body), dueDate })
          .catch(rejectUnknownBank);
      });
    }
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<void> {
    await this.deposits.manager.transaction(async (manager) => {
      await lockOwn(manager, userId, id);
      await checkRecent(manager, id);
      await manager.delete(TermDeposit, { id });
    });
  }

  /** At any age: the term can be longer than the 3 months of the lock. */
  async withdraw(
    userId: string,
    id: string,
    { date, amount }: WithdrawTermDepositDto,
  ): Promise<TermDeposit> {
    await this.deposits.manager.transaction(async (manager) => {
      const deposit = await lockOwn(manager, userId, id);
      if (deposit.withdrawnOn !== null) throw depositWithdrawn();
      if (date < deposit.date || date > today()) throw invalidWithdrawalDate();
      // Each bank has its own penalty, so there's nothing to work out.
      if (!amount && statusOn(deposit, date) !== TermDepositStatus.Matured) {
        throw withdrawnAmountRequired();
      }
      await manager.update(
        TermDeposit,
        { id },
        {
          withdrawnOn: date,
          withdrawnAmount: amount ?? maturityAmount(deposit),
          withdrawnAt: () => 'now()',
        },
      );
    });
    return this.get(userId, id);
  }

  /** Undoes a withdrawal that was a mistake. */
  async reopen(userId: string, id: string): Promise<TermDeposit> {
    await this.deposits.manager.transaction(async (manager) => {
      const deposit = await lockOwn(manager, userId, id);
      if (deposit.withdrawnOn === null) throw depositNotWithdrawn();
      const { affected } = await manager.update(
        TermDeposit,
        { id, withdrawnAt: isRecent() },
        { withdrawnOn: null, withdrawnAmount: null, withdrawnAt: null },
      );
      if (!affected) throw recordLocked();
    });
    return this.get(userId, id);
  }
}

/** TypeORM leaves out the undefined ones. */
const columnsOf = (body: UpdateTermDepositDto) => ({
  bankId: body.bankId,
  amount: body.amount,
  interestRate: body.interestRate,
  interestPayment: body.interestPayment,
  term: body.term,
  termUnit: body.termUnit,
  date: body.date,
  isPreexisting: body.isPreexisting,
  description: body.description,
});

async function lockOwn(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<TermDeposit> {
  const deposit = await manager.findOne(TermDeposit, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!deposit) throw termDepositNotFound();
  return deposit;
}

async function checkRecent(manager: EntityManager, id: string): Promise<void> {
  if (!(await manager.existsBy(TermDeposit, { id, createdAt: isRecent() })))
    throw recordLocked();
}

const depositWithdrawn = () =>
  new ConflictException('The term deposit was withdrawn', {
    errorCode: 'DEPOSIT_WITHDRAWN',
  });

const depositNotWithdrawn = () =>
  new ConflictException('The term deposit was not withdrawn', {
    errorCode: 'DEPOSIT_NOT_WITHDRAWN',
  });

const invalidWithdrawalDate = () =>
  new BadRequestException('Date is before the deposit or after today', {
    errorCode: 'INVALID_WITHDRAWAL_DATE',
  });

const withdrawnAmountRequired = () =>
  new BadRequestException('Send the amount received before the due date', {
    errorCode: 'WITHDRAWN_AMOUNT_REQUIRED',
  });

function rejectUnknownBank(error: unknown): never {
  if (violates(error, DEPOSIT_BANK_KEY)) {
    throw new BadRequestException('Bank not found', {
      errorCode: 'BANK_NOT_FOUND',
    });
  }
  throw error;
}
