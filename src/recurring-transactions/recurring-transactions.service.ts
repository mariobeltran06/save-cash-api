import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { today } from '../common/today.js';
import { countryNotFound } from '../countries/country-code.js';
import {
  invalidAccountPayment,
  payingAccountNotFound,
} from '../savings/savings-errors.js';
import { SavingsAccount } from '../savings/savings-account.entity.js';
import { SavingsAccountStatus } from '../savings/savings-enums.js';
import {
  type AccountChoice,
  isBankAccount,
  ofKind,
  payingAccountOf,
} from '../savings/savings-ledger.js';
import { remittanceInExpense } from '../transactions/remittance.js';
import { TransactionType } from '../transactions/transaction-type.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { CreateRecurringTransactionDto } from './dto/create-recurring-transaction.dto.js';
import { ListRecurringTransactionsQueryDto } from './dto/list-recurring-transactions-query.dto.js';
import { UpdateRecurringTransactionDto } from './dto/update-recurring-transaction.dto.js';
import { recordDue } from './record-due.js';
import { dayAfter, firstDateFrom } from './recurring-dates.js';
import { RecurringStatus } from './recurring-enums.js';
import {
  RECURRING_CARD_KEY,
  RECURRING_CATEGORY_KEY,
  RECURRING_END_CHECK,
  RECURRING_COUNTRY_KEY,
  RECURRING_REMITTANCE_CHECK,
  RecurringTransaction,
} from './recurring-transaction.entity.js';

export const recurringNotFound = (): NotFoundException =>
  new NotFoundException('Recurring transaction not found');

const CONDITIONS = {
  [RecurringStatus.Active]: { nextDate: Not(IsNull()) },
  [RecurringStatus.Paused]: { isPaused: true },
  [RecurringStatus.Finished]: { isPaused: false, nextDate: IsNull() },
};

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class RecurringTransactionsService {
  constructor(
    @InjectRepository(RecurringTransaction)
    private readonly plans: Repository<RecurringTransaction>,
  ) {}

  async create(
    userId: string,
    body: CreateRecurringTransactionDto,
  ): Promise<RecurringTransaction> {
    const id = uuidV7();
    const { type, name, amount, categoryId, frequency, startDate } = body;
    const dates = { frequency, startDate, endDate: body.endDate ?? null };
    await this.plans.manager.transaction(async (manager) => {
      const payment = await paymentAfter(
        manager,
        { userId, type, creditCardId: null, accountId: null, account: null },
        body,
      );
      await manager
        .insert(RecurringTransaction, {
          id,
          userId,
          type,
          name,
          amount,
          categoryId: categoryId ?? null,
          remittanceSender: body.remittanceSender,
          remittanceCountry: body.remittanceCountry,
          remittanceChannel: body.remittanceChannel,
          ...payment,
          ...dates,
          nextDate: firstDateFrom(dates, today()),
        })
        .catch(rejectBrokenRule);
    });
    // One that starts today is recorded already in this request.
    await recordDue(this.plans.manager, userId);
    return this.get(userId, id);
  }

  list(
    userId: string,
    { type, status, ...page }: ListRecurringTransactionsQueryDto,
  ): Promise<Page<RecurringTransaction>> {
    const query = this.plans
      .createQueryBuilder('plan')
      .leftJoinAndSelect('plan.category', 'category')
      .leftJoinAndSelect('plan.creditCard', 'creditCard')
      .leftJoinAndSelect('plan.account', 'account')
      .where('plan.userId = :userId', { userId });
    if (type) query.andWhere('plan.type = :type', { type });
    if (status) query.andWhere(CONDITIONS[status]);
    return paginate(query, page, 'name', 'ASC');
  }

  async get(userId: string, id: string): Promise<RecurringTransaction> {
    const plan = await this.plans.findOne({
      where: { id, userId },
      relations: { category: true, creditCard: true, account: true },
    });
    if (!plan) throw recurringNotFound();
    return plan;
  }

  async update(
    userId: string,
    id: string,
    body: UpdateRecurringTransactionDto,
  ): Promise<RecurringTransaction> {
    if (Object.values(body).some((value) => value !== undefined)) {
      // The days until today still go with the old terms.
      await recordDue(this.plans.manager, userId);
      await this.plans.manager.transaction(async (manager) => {
        const old = await manager.findOne(RecurringTransaction, {
          where: { id, userId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!old) throw recurringNotFound();
        const account =
          old.accountId === null
            ? null
            : await manager.findOneBy(SavingsAccount, { id: old.accountId });
        const { type, creditCardId, accountId } = old;
        const payment = await paymentAfter(
          manager,
          { userId, type, creditCardId, accountId, account },
          body,
        );
        const {
          frequency = old.frequency,
          startDate = old.startDate,
          endDate = old.endDate,
          isPaused = old.isPaused,
        } = body;
        const dates = { frequency, startDate, endDate };
        await manager
          .update(
            RecurringTransaction,
            { id },
            {
              // TypeORM leaves out the undefined ones.
              name: body.name,
              amount: body.amount,
              categoryId: body.categoryId,
              remittanceSender: body.remittanceSender,
              remittanceCountry: body.remittanceCountry,
              remittanceChannel: body.remittanceChannel,
              ...payment,
              ...dates,
              isPaused,
              nextDate: isPaused ? null : nextDateOf(old.lastDate, dates),
            },
          )
          .catch(rejectBrokenRule);
      });
      await recordDue(this.plans.manager, userId);
    }
    return this.get(userId, id);
  }

  /** What it already recorded stays, by the foreign key. */
  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.plans.delete({ id, userId });
    if (!affected) throw recurringNotFound();
  }
}

/** From today on, without the days that are already recorded. */
function nextDateOf(
  lastDate: string | null,
  dates: Parameters<typeof firstDateFrom>[0],
): string | null {
  const day = today();
  const isRecorded = lastDate !== null && lastDate >= day;
  return firstDateFrom(dates, isRecorded ? dayAfter(lastDate) : day);
}

type Payment = Pick<RecurringTransaction, 'creditCardId' | 'accountId'>;
type PaymentChoice = AccountChoice & { creditCardId?: string | null };

/**
 * The card or the account after a change. A new one replaces the one that it
 * had, and null takes away only the one of that field.
 */
async function paymentAfter(
  manager: EntityManager,
  old: Payment & Pick<RecurringTransaction, 'userId' | 'type' | 'account'>,
  { creditCardId, ...choice }: PaymentChoice,
): Promise<Payment> {
  const chosen = payingAccountOf(choice);
  if (chosen) {
    const isIncome = old.type === TransactionType.Income;
    if (creditCardId || (isIncome && !chosen.isBank)) {
      throw invalidAccountPayment(chosen);
    }
    const isOpen = await manager.existsBy(SavingsAccount, {
      id: chosen.id,
      userId: old.userId,
      status: SavingsAccountStatus.Active,
      ...ofKind(chosen.isBank),
    });
    if (!isOpen) throw payingAccountNotFound(chosen);
    return { creditCardId: null, accountId: chosen.id };
  }
  if (creditCardId) {
    if (old.type === TransactionType.Income) {
      throw new BadRequestException(
        'A recurring income cannot have a credit card',
        { errorCode: 'INVALID_PAYMENT_METHOD' },
      );
    }
    return { creditCardId, accountId: null };
  }
  const field =
    old.account && isBankAccount(old.account)
      ? choice.bankAccountId
      : choice.savingsAccountId;
  return {
    creditCardId: creditCardId === null ? null : old.creditCardId,
    accountId: field === null ? null : old.accountId,
  };
}

function rejectBrokenRule(error: unknown): never {
  if (violates(error, RECURRING_CATEGORY_KEY)) {
    throw new BadRequestException('Category not found for this type', {
      errorCode: 'INVALID_CATEGORY',
    });
  }
  if (violates(error, RECURRING_CARD_KEY)) {
    throw new BadRequestException('Credit card not found', {
      errorCode: 'CREDIT_CARD_NOT_FOUND',
    });
  }
  if (violates(error, RECURRING_COUNTRY_KEY)) throw countryNotFound();
  if (violates(error, RECURRING_REMITTANCE_CHECK)) {
    throw remittanceInExpense();
  }
  if (violates(error, RECURRING_END_CHECK)) {
    throw new BadRequestException('End date is before the start date', {
      errorCode: 'INVALID_END_DATE',
    });
  }
  throw error;
}
