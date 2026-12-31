import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { fromCents, toCents } from '../common/money.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { CreateLoanMovementDto } from './dto/create-loan-movement.dto.js';
import { CreateLoanDto } from './dto/create-loan.dto.js';
import { ListLoanMovementsQueryDto } from './dto/list-loan-movements-query.dto.js';
import { ListLoansQueryDto } from './dto/list-loans-query.dto.js';
import { UpdateLoanDto } from './dto/update-loan.dto.js';
import { LoanMovementType, LoanStatus } from './loan-enums.js';
import { settle } from './loan-ledger.js';
import { LoanMovement } from './loan-movement.entity.js';
import {
  Loan,
  LOAN_BALANCE,
  LOAN_INTEREST_PERIOD_CHECK,
  LOAN_PAYMENT_DATE_CHECK,
} from './loan.entity.js';

export const loanNotFound = (): NotFoundException =>
  new NotFoundException('Loan not found');

export const movementNotFound = (): NotFoundException =>
  new NotFoundException('Movement not found');

const loanBelowPaid = () =>
  new BadRequestException('Loan total is less than what was already paid', {
    errorCode: 'LOAN_BELOW_PAID',
  });

const paymentExceedsLoan = () =>
  new BadRequestException('Payment is more than what is left to pay', {
    errorCode: 'PAYMENT_EXCEEDS_LOAN',
  });

/**
 * Every query carries the owner, so nobody reaches someone else's rows. A loan
 * and its movements change only while its row is locked, along with its sums.
 */
@Injectable()
export class LoansService {
  constructor(
    @InjectRepository(Loan)
    private readonly loans: Repository<Loan>,
    @InjectRepository(LoanMovement)
    private readonly movements: Repository<LoanMovement>,
  ) {}

  async create(userId: string, body: CreateLoanDto): Promise<Loan> {
    const id = uuidV7();
    await this.loans
      .insert({
        id,
        userId,
        person: body.person,
        amount: body.amount,
        interestRate: body.interestRate ?? '0',
        interestPeriod: body.interestPeriod ?? null,
        installmentAmount: body.installmentAmount,
        frequency: body.frequency,
        date: body.date,
        settledOn: body.date,
        firstPaymentDate: body.firstPaymentDate,
        description: body.description ?? null,
      })
      .catch(rejectBrokenRule);
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  list(
    userId: string,
    { status, ...page }: ListLoansQueryDto,
  ): Promise<Page<Loan>> {
    const query = this.loans
      .createQueryBuilder('loan')
      .where('loan.userId = :userId', { userId });
    if (status) {
      // Without the interest of today: it only grows from something owed.
      const comparison = status === LoanStatus.Paid ? '=' : '>';
      query.andWhere(`${LOAN_BALANCE} ${comparison} 0`);
    }
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<Loan> {
    const loan = await this.loans.findOneBy({ id, userId });
    if (!loan) throw loanNotFound();
    return loan;
  }

  async update(userId: string, id: string, body: UpdateLoanDto): Promise<Loan> {
    // TypeORM leaves out the undefined ones.
    const changes = {
      person: body.person,
      amount: body.amount,
      interestRate: body.interestRate === null ? '0' : body.interestRate,
      interestPeriod: body.interestRate === null ? null : body.interestPeriod,
      installmentAmount: body.installmentAmount,
      frequency: body.frequency,
      date: body.date,
      firstPaymentDate: body.firstPaymentDate,
      description: body.description,
    };
    if (Object.values(changes).some((value) => value !== undefined)) {
      await this.change(userId, id, loanBelowPaid, async (manager) => {
        // Without the old sums, which could break the check with a new amount.
        const noSums = {
          addedAmount: '0',
          paidAmount: '0',
          interestAmount: '0',
        };
        await manager
          .update(Loan, { id }, { ...changes, ...noSums })
          .catch(rejectBrokenRule);
      });
    }
    return this.get(userId, id);
  }

  /** Its movements go with it, by the foreign key. */
  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.loans.delete({ id, userId });
    if (!affected) throw loanNotFound();
  }

  async addMovement(
    userId: string,
    loanId: string,
    { type, amount, date, description }: CreateLoanMovementDto,
  ): Promise<LoanMovement> {
    const id = uuidV7();
    await this.change(
      userId,
      loanId,
      paymentExceedsLoan,
      async (manager, { installmentAmount }) => {
        await manager.insert(LoanMovement, {
          id,
          loanId,
          type,
          amount,
          date,
          description: description ?? null,
        });
        if (type !== LoanMovementType.Payment) return;
        // Read back, because PostgreSQL turns an amount of "5" into "5.00".
        const payment = await manager.findOneByOrFail(LoanMovement, { id });
        const extra = toCents(payment.amount) - toCents(installmentAmount);
        if (extra > 0n) {
          await manager.update(
            LoanMovement,
            { id },
            { extraAmount: fromCents(extra) },
          );
        }
      },
    );
    const movement = await this.movements.findOneBy({ id });
    if (!movement) throw movementNotFound();
    return movement;
  }

  async listMovements(
    userId: string,
    loanId: string,
    { type, ...page }: ListLoanMovementsQueryDto,
  ): Promise<Page<LoanMovement>> {
    await this.get(userId, loanId);
    const query = this.movements
      .createQueryBuilder('movement')
      .where('movement.loanId = :loanId', { loanId });
    if (type) query.andWhere('movement.type = :type', { type });
    return paginate(query, page, 'date');
  }

  async deleteMovement(
    userId: string,
    loanId: string,
    id: string,
  ): Promise<void> {
    await this.change(userId, loanId, loanBelowPaid, async (manager) => {
      const { affected } = await manager.delete(LoanMovement, { id, loanId });
      if (!affected) throw movementNotFound();
    });
  }

  /** Locks the loan, makes the change and works out its sums again. */
  private async change(
    userId: string,
    id: string,
    overpaid: () => Error,
    makeChange: (manager: EntityManager, loan: Loan) => Promise<void>,
  ): Promise<void> {
    await this.loans.manager.transaction(async (manager) => {
      const loan = await manager.findOne(Loan, {
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!loan) throw loanNotFound();
      await makeChange(manager, loan);

      const changed = await manager.findOneByOrFail(Loan, { id });
      const movements = await manager.find(LoanMovement, {
        where: { loanId: id },
        // By the order of the enum, additions go before payments.
        order: { date: 'ASC', type: 'ASC', id: 'ASC' },
      });
      if (movements[0] && movements[0].date < changed.date) {
        throw new BadRequestException('A movement is before the loan date', {
          errorCode: 'INVALID_MOVEMENT_DATE',
        });
      }
      const sums = settle(changed, movements);
      if (!sums) throw overpaid();
      await manager.update(Loan, { id }, sums);
    });
  }
}

function rejectBrokenRule(error: unknown): never {
  if (violates(error, LOAN_PAYMENT_DATE_CHECK)) {
    throw new BadRequestException(
      'First payment date is before the loan date',
      {
        errorCode: 'INVALID_PAYMENT_DATE',
      },
    );
  }
  if (violates(error, LOAN_INTEREST_PERIOD_CHECK)) {
    throw new BadRequestException('Interest rate needs an interest period', {
      errorCode: 'INTEREST_PERIOD_REQUIRED',
    });
  }
  throw error;
}
