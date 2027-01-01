import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { AMOUNT } from '../common/validation/is-amount.decorator.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { today } from '../common/today.js';
import {
  payFromSavings,
  payIntoSavings,
  undoPayIntoSavings,
} from '../savings/savings-ledger.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { DepositTermUnit, TermDepositStatus } from './deposit-enums.js';
import { dueDateOf, maturityAmount, statusOn } from './deposit-terms.js';
import { CreateTermDepositDto } from './dto/create-term-deposit.dto.js';
import { ListTermDepositsQueryDto } from './dto/list-term-deposits-query.dto.js';
import { RenewTermDepositDto } from './dto/renew-term-deposit.dto.js';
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
    await this.deposits.manager.transaction(async (manager) => {
      await manager
        .insert(TermDeposit, { ...columnsOf(body), id, userId, dueDate })
        .catch(rejectUnknownBank);
      await takeFromSavings(manager, id, body.savingsAccountId);
    });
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
      .leftJoinAndSelect('deposit.renewal', 'renewal')
      .leftJoinAndSelect('deposit.savingsMovement', 'savings')
      .leftJoinAndSelect('savings.account', 'account')
      .leftJoinAndSelect('deposit.payoutMovement', 'payout')
      .leftJoinAndSelect('payout.account', 'payoutAccount')
      .where('deposit.userId = :userId', { userId });
    if (bankId) query.andWhere('deposit.bankId = :bankId', { bankId });
    if (status) query.andWhere(STATUS_FILTERS[status], { today: today() });
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<TermDeposit> {
    const deposit = await this.deposits.findOne({
      where: { id, userId },
      relations: {
        bank: true,
        renewal: true,
        savingsMovement: { account: true },
        payoutMovement: { account: true },
      },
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
        await takeFromSavings(manager, id, body.savingsAccountId);
      });
    }
    return this.get(userId, id);
  }

  /**
   * Deleting a renewal undoes it, so the old deposit is in the bank again. The
   * withdrawal of a savings account goes with it, by the foreign key.
   */
  async delete(userId: string, id: string): Promise<void> {
    await this.deposits.manager.transaction(async (manager) => {
      const { renewedFromId } = await lockOwn(manager, userId, id);
      await checkNotRenewed(manager, id);
      await checkRecent(manager, id);
      await undoPayIntoSavings(manager, userId, id, async () => {
        await manager.delete(TermDeposit, { id });
      });
      if (renewedFromId !== null) {
        await manager.update(TermDeposit, { id: renewedFromId }, IN_BANK);
      }
    });
  }

  /** At any age: the term can be longer than the 3 months of the lock. */
  async withdraw(
    userId: string,
    id: string,
    { date, amount, savingsAccountId }: WithdrawTermDepositDto,
  ): Promise<TermDeposit> {
    await this.deposits.manager.transaction(async (manager) => {
      const deposit = await lockOwn(manager, userId, id);
      const received = await takeOut(manager, deposit, date, amount);
      if (savingsAccountId) {
        await payIntoSavings(manager, userId, savingsAccountId, id, {
          amount: received,
          date,
          description: deposit.description,
        });
      }
    });
    return this.get(userId, id);
  }

  /**
   * Withdraws it and opens another one on the same day, so the balance only
   * changes by what didn't stay. Returns the new one.
   */
  async renew(
    userId: string,
    id: string,
    { receivedAmount, ...body }: RenewTermDepositDto,
  ): Promise<TermDeposit> {
    const newId = uuidV7();
    await this.deposits.manager.transaction(async (manager) => {
      const old = await lockOwn(manager, userId, id);
      const date = body.date ?? old.dueDate;
      const received = await takeOut(manager, old, date, receivedAmount);
      const amount = body.amount ?? received;
      // The interest of a huge one may not fit in the column.
      if (!AMOUNT.test(amount)) throw renewalTooLarge();
      const term = body.term ?? old.term;
      const termUnit = body.termUnit ?? old.termUnit;
      const dueDate = dueDateOf({ date, term, termUnit });
      if (dueDate === null) throw invalidTerm();
      await manager.insert(TermDeposit, {
        id: newId,
        userId,
        bankId: old.bankId,
        renewedFromId: id,
        amount,
        interestRate: body.interestRate ?? old.interestRate,
        interestPayment: body.interestPayment ?? old.interestPayment,
        term,
        termUnit,
        date,
        dueDate,
        description:
          body.description === undefined ? old.description : body.description,
      });
    });
    return this.get(userId, newId);
  }

  /** Undoes a withdrawal that was a mistake. */
  async reopen(userId: string, id: string): Promise<TermDeposit> {
    await this.deposits.manager.transaction(async (manager) => {
      const deposit = await lockOwn(manager, userId, id);
      if (deposit.withdrawnOn === null) throw depositNotWithdrawn();
      await checkNotRenewed(manager, id);
      await undoPayIntoSavings(manager, userId, id, async () => {
        const { affected } = await manager.update(
          TermDeposit,
          { id, withdrawnAt: isRecent() },
          IN_BANK,
        );
        if (!affected) throw recordLocked();
      });
    });
    return this.get(userId, id);
  }
}

const IN_BANK = { withdrawnOn: null, withdrawnAmount: null, withdrawnAt: null };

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

/** The bank gives back a locked deposit. Returns how much. */
async function takeOut(
  manager: EntityManager,
  deposit: TermDeposit,
  date: string,
  amount: string | null | undefined,
): Promise<string> {
  if (deposit.withdrawnOn !== null) throw depositWithdrawn();
  if (date < deposit.date || date > today()) throw invalidWithdrawalDate();
  // Each bank has its own penalty, so there's nothing to work out.
  if (!amount && statusOn(deposit, date) !== TermDepositStatus.Matured) {
    throw withdrawnAmountRequired();
  }
  const withdrawnAmount = amount ?? maturityAmount(deposit);
  await manager.update(
    TermDeposit,
    { id: deposit.id },
    { withdrawnOn: date, withdrawnAmount, withdrawnAt: () => 'now()' },
  );
  return withdrawnAmount;
}

/**
 * After a change, makes the withdrawal that opened the deposit match it. With
 * an undefined account it keeps the one that it had, if there was one.
 */
async function takeFromSavings(
  manager: EntityManager,
  id: string,
  accountId: string | null | undefined,
): Promise<void> {
  const paid = { termDepositId: id };
  const payingId =
    accountId === undefined
      ? (await manager.findOneBy(SavingsMovement, paid))?.accountId
      : accountId;
  if (!payingId) {
    await manager.delete(SavingsMovement, paid);
    return;
  }
  const { userId, amount, date, description, isPreexisting, renewedFromId } =
    await manager.findOneByOrFail(TermDeposit, { id });
  // That money was there before, or came from the old deposit.
  if (isPreexisting || renewedFromId !== null) throw invalidDepositSource();
  const withdrawal = { amount, date, description };
  await payFromSavings(manager, userId, payingId, paid, withdrawal);
}

async function checkNotRenewed(
  manager: EntityManager,
  id: string,
): Promise<void> {
  if (await manager.existsBy(TermDeposit, { renewedFromId: id })) {
    throw new ConflictException('The term deposit was renewed', {
      errorCode: 'DEPOSIT_RENEWED',
    });
  }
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

const invalidDepositSource = () =>
  new BadRequestException('This deposit was not opened from savings', {
    errorCode: 'INVALID_DEPOSIT_SOURCE',
  });

const renewalTooLarge = () =>
  new BadRequestException('The renewed amount is too large', {
    errorCode: 'RENEWAL_TOO_LARGE',
  });

function rejectUnknownBank(error: unknown): never {
  if (violates(error, DEPOSIT_BANK_KEY)) {
    throw new BadRequestException('Bank not found', {
      errorCode: 'BANK_NOT_FOUND',
    });
  }
  throw error;
}
