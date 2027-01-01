import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Not, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { recordLocked, isRecent } from '../common/record-lock.js';
import { fromCents, toCents } from '../common/money.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { invalidAccountPayment } from '../savings/savings-errors.js';
import {
  isBankAccount,
  payFromSavings,
  payingAccountOf,
} from '../savings/savings-ledger.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';
import { User } from '../users/user.entity.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { CreateLoanMovementDto } from './dto/create-loan-movement.dto.js';
import { CreateLoanDto } from './dto/create-loan.dto.js';
import { LoanPayoffDto } from './dto/loan-payoff.dto.js';
import { ListLoanMovementsQueryDto } from './dto/list-loan-movements-query.dto.js';
import { ListLoansQueryDto } from './dto/list-loans-query.dto.js';
import { UpdateLoanDto } from './dto/update-loan.dto.js';
import { LoanDirection, LoanMovementType, LoanStatus } from './loan-enums.js';
import { balanceOn, isPaid, settle } from './loan-ledger.js';
import { LoanMovement, LOAN_PRINCIPAL_CHECK } from './loan-movement.entity.js';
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

const invalidMovementDate = () =>
  new BadRequestException('A movement is before the loan date', {
    errorCode: 'INVALID_MOVEMENT_DATE',
  });

const invalidCounterparty = () =>
  new BadRequestException('Send the person or the email of someone else', {
    errorCode: 'INVALID_COUNTERPARTY',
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
    const counterparty = await this.findCounterparty(userId, body);
    if (!counterparty) throw invalidCounterparty();
    const id = uuidV7();
    await this.loans
      .insert({
        id,
        userId,
        direction: body.direction,
        ...counterparty,
        amount: body.amount,
        remainingPrincipal: body.amount,
        interestRate: body.interestRate ?? '0',
        interestPeriod: body.interestPeriod ?? null,
        installmentAmount: body.installmentAmount,
        frequency: body.frequency,
        date: body.date,
        settledOn: body.date,
        firstPaymentDate: body.firstPaymentDate,
        affectsBalance: body.affectsBalance,
        description: body.description ?? null,
      })
      .catch(rejectBrokenRule);
    // Read back, because PostgreSQL turns an amount of "5" into "5.00".
    return this.get(userId, id);
  }

  list(
    userId: string,
    { direction, status, ...page }: ListLoansQueryDto,
  ): Promise<Page<Loan>> {
    const query = this.loans
      .createQueryBuilder('loan')
      .where('loan.userId = :userId', { userId });
    if (direction) query.andWhere('loan.direction = :direction', { direction });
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
      direction: body.direction,
      ...(await this.findCounterparty(userId, body)),
      amount: body.amount,
      interestRate: body.interestRate === null ? '0' : body.interestRate,
      interestPeriod: body.interestRate === null ? null : body.interestPeriod,
      installmentAmount: body.installmentAmount,
      frequency: body.frequency,
      date: body.date,
      firstPaymentDate: body.firstPaymentDate,
      affectsBalance: body.affectsBalance,
      description: body.description,
    };
    if (Object.values(changes).some((value) => value !== undefined)) {
      await this.change(userId, id, loanBelowPaid, async (manager, loan) => {
        await keepOldPayments(manager, loan);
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
    await this.loans.manager.transaction(async (manager) => {
      const loan = await lockLoan(manager, userId, id);
      await keepOldPayments(manager, loan);
      await manager.delete(Loan, { id });
    });
  }

  async addMovement(
    userId: string,
    loanId: string,
    body: CreateLoanMovementDto,
  ): Promise<LoanMovement> {
    const id = uuidV7();
    await this.change(userId, loanId, paymentExceedsLoan, (manager, loan) =>
      insertMovement(manager, loan, id, body),
    );
    return this.getMovement(id);
  }

  /** Pays all that is owed on a day. */
  async payOff(
    userId: string,
    loanId: string,
    { date, ...payment }: LoanPayoffDto,
  ): Promise<LoanMovement> {
    const id = uuidV7();
    await this.change(
      userId,
      loanId,
      paymentExceedsLoan,
      async (manager, loan) => {
        if (date < loan.date) throw invalidMovementDate();
        const movements = await findMovements(manager, loanId);
        const sums = settle(
          loan,
          movements.filter((movement) => movement.date <= date),
        );
        // They were settled before, so only the types allow a null here.
        if (!sums) throw paymentExceedsLoan();
        const { remaining } = balanceOn(loan, date, sums);
        if (remaining === 0n) {
          throw new BadRequestException('Nothing is owed on that date', {
            errorCode: 'LOAN_ALREADY_PAID',
          });
        }
        await insertMovement(manager, loan, id, {
          type: LoanMovementType.Payment,
          amount: fromCents(remaining),
          date,
          ...payment,
        });
      },
    );
    return this.getMovement(id);
  }

  async listMovements(
    userId: string,
    loanId: string,
    { type, ...page }: ListLoanMovementsQueryDto,
  ): Promise<Page<LoanMovement>> {
    await this.get(userId, loanId);
    const query = this.movements
      .createQueryBuilder('movement')
      .leftJoinAndSelect('movement.savingsMovement', 'savings')
      .leftJoinAndSelect('savings.account', 'account')
      .where('movement.loanId = :loanId', { loanId });
    if (type) query.andWhere('movement.type = :type', { type });
    return paginate(query, page, 'date');
  }

  async deleteMovement(
    userId: string,
    loanId: string,
    id: string,
  ): Promise<void> {
    await this.change(userId, loanId, loanBelowPaid, async (manager, loan) => {
      await keepOldPayments(manager, loan, id);
      const { affected } = await manager.delete(LoanMovement, { id, loanId });
      if (!affected) throw movementNotFound();
    });
  }

  private async getMovement(id: string): Promise<LoanMovement> {
    const movement = await this.movements.findOne({
      where: { id },
      relations: { savingsMovement: { account: true } },
    });
    if (!movement) throw movementNotFound();
    return movement;
  }

  /** The columns of who is on the other side. Undefined if there's nobody. */
  private async findCounterparty(
    userId: string,
    { person, email }: Pick<UpdateLoanDto, 'person' | 'email'>,
  ): Promise<
    Pick<Loan, 'email' | 'firstName' | 'lastName' | 'relationship'> | undefined
  > {
    if (person && email) throw invalidCounterparty();
    if (person) {
      const { firstName, lastName, relationship = null } = person;
      return { email: null, firstName, lastName, relationship };
    }
    if (!email) return undefined;
    const user = await this.loans.manager.findOneBy(User, { email });
    if (!user) {
      throw new BadRequestException('No other user has that email', {
        errorCode: 'USER_NOT_FOUND',
      });
    }
    if (user.id === userId) throw invalidCounterparty();
    return { email, firstName: null, lastName: null, relationship: null };
  }

  /** Locks the loan, makes the change and works out its sums again. */
  private async change(
    userId: string,
    id: string,
    overpaid: () => Error,
    makeChange: (manager: EntityManager, loan: Loan) => Promise<void>,
  ): Promise<void> {
    await this.loans.manager.transaction(async (manager) => {
      const loan = await lockLoan(manager, userId, id);
      await makeChange(manager, loan);

      const changed = await manager.findOneByOrFail(Loan, { id });
      if (changed.direction === LoanDirection.Lent) {
        // The user receives its payments, so no account can have made them.
        const loanMovement = { loanId: id };
        const paid = await manager.findOne(SavingsMovement, {
          where: { loanMovement },
          relations: { account: true },
        });
        if (paid) {
          throw invalidAccountPayment({ isBank: isBankAccount(paid.account) });
        }
      }
      const movements = await findMovements(manager, id);
      if (movements[0] && movements[0].date < changed.date) {
        throw invalidMovementDate();
      }
      const sums = settle(changed, movements);
      if (!sums) throw overpaid();
      await manager.update(Loan, { id }, sums);
    });
  }
}

async function lockLoan(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<Loan> {
  const loan = await manager.findOne(Loan, {
    where: { id, userId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!loan) throw loanNotFound();
  return loan;
}

/**
 * Once a loan is paid in full, its old payments can't change or go. Checks one
 * movement, or all of them.
 */
async function keepOldPayments(
  manager: EntityManager,
  loan: Loan,
  movementId?: string,
): Promise<void> {
  if (!isPaid(loan)) return;
  const hasOldPayment = await manager.existsBy(LoanMovement, {
    ...(movementId !== undefined && { id: movementId }),
    loanId: loan.id,
    type: LoanMovementType.Payment,
    createdAt: Not(isRecent()),
  });
  if (hasOldPayment) throw recordLocked();
}

const findMovements = (
  manager: EntityManager,
  loanId: string,
): Promise<LoanMovement[]> =>
  manager.find(LoanMovement, {
    where: { loanId },
    // By the order of the enum, additions go before payments.
    order: { date: 'ASC', type: 'ASC', id: 'ASC' },
  });

async function insertMovement(
  manager: EntityManager,
  { id: loanId, userId, direction, installmentAmount }: Loan,
  id: string,
  {
    type,
    amount,
    principalAmount,
    date,
    description,
    ...choice
  }: CreateLoanMovementDto,
): Promise<void> {
  await manager
    .insert(LoanMovement, {
      id,
      loanId,
      type,
      amount,
      principalAmount: principalAmount ?? '0',
      date,
      description: description ?? null,
    })
    .catch(rejectWrongPrincipal);
  const account = payingAccountOf(choice);
  if (account) {
    if (
      type !== LoanMovementType.Payment ||
      direction !== LoanDirection.Borrowed
    ) {
      throw invalidAccountPayment(account);
    }
    const payment = { amount, date, description };
    const paid = { loanMovementId: id };
    await payFromSavings(manager, userId, account, paid, payment);
  }
  if (type !== LoanMovementType.Payment) return;
  // Read back, because PostgreSQL turns an amount of "5" into "5.00".
  const payment = await manager.findOneByOrFail(LoanMovement, { id });
  const principal = toCents(payment.principalAmount);
  const overInstallment =
    toCents(payment.amount) - principal - toCents(installmentAmount);
  const extra = principal + (overInstallment > 0n ? overInstallment : 0n);
  await manager.update(LoanMovement, { id }, { extraAmount: fromCents(extra) });
}

function rejectWrongPrincipal(error: unknown): never {
  if (violates(error, LOAN_PRINCIPAL_CHECK)) {
    throw new BadRequestException(
      'Principal amount must be part of a payment',
      {
        errorCode: 'INVALID_PRINCIPAL_AMOUNT',
      },
    );
  }
  throw error;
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
