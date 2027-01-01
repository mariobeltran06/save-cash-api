import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  EntityManager,
  FindOptionsRelations,
  FindOptionsWhere,
  IsNull,
  Not,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { violates } from '../common/database-error.js';
import { fromCents, toCents, withCents } from '../common/money.js';
import { Page } from '../common/pagination/page.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { paginate } from '../common/pagination/paginate.js';
import { isRecent, recordLocked } from '../common/record-lock.js';
import { LoanStatus } from '../loans/loan-enums.js';
import { payFromSavings, payingAccountOf } from '../savings/savings-ledger.js';
import { uuidV7 } from '../transactions/uuid-v7.js';
import { BankCreditPayment } from './bank-credit-payment.entity.js';
import {
  BankCredit,
  CREDIT_BALANCE,
  CREDIT_BANK_KEY,
  CREDIT_CARD_KEY,
  CREDIT_INSURANCE_CHECK,
  CREDIT_PAYMENT_DATE_CHECK,
  CREDIT_TERM_CHECK,
} from './bank-credit.entity.js';
import {
  allowsPrincipalOn,
  balanceOn,
  isPaid,
  type RateChange,
  settle,
} from './credit-ledger.js';
import { CreditKind } from './credit-enums.js';
import { CreateBankCreditDto } from './dto/create-bank-credit.dto.js';
import { CreateCreditPaymentDto } from './dto/create-credit-payment.dto.js';
import { CreditPayoffDto } from './dto/credit-payoff.dto.js';
import { UpdateBankCreditDto } from './dto/update-bank-credit.dto.js';

export const paymentNotFound = (): NotFoundException =>
  new NotFoundException('Payment not found');

export const badRequest = (
  message: string,
  errorCode: string,
): BadRequestException => new BadRequestException(message, { errorCode });

const creditBelowPaid = () =>
  badRequest(
    'Credit total is less than what was already paid',
    'CREDIT_BELOW_PAID',
  );

const paymentExceedsCredit = () =>
  badRequest(
    'Payment is more than what is left to pay',
    'PAYMENT_EXCEEDS_CREDIT',
  );

const paymentBeforeCredit = () =>
  badRequest('A payment is before the credit date', 'PAYMENT_BEFORE_CREDIT');

/** The fields of a credit of any kind that the user can change. */
export type CreditChanges = UpdateBankCreditDto & {
  creditCardId?: string;
  hasTaxAmnesty?: boolean;
  overdueAfterDays?: number;
  overdueInterestRate?: string | null;
  rateChanges?: RateChange[];
};
export type NewCredit = CreditChanges &
  Pick<
    CreateBankCreditDto,
    'amount' | 'interestRate' | 'term' | 'date' | 'firstPaymentDate'
  >;

/** For a query of credits: only the ones of a kind. */
export const ofKind = (kind: CreditKind) =>
  ({
    bankId: kind === CreditKind.Bank ? Not(IsNull()) : IsNull(),
    creditCardId: kind === CreditKind.ExtraFinancing ? Not(IsNull()) : IsNull(),
    hasTaxAmnesty: kind === CreditKind.TaxDebt ? Not(IsNull()) : IsNull(),
  }) satisfies FindOptionsWhere<BankCredit>;

/**
 * What bank credits, extra financings and tax debts share: they are paid the
 * same way.
 * Every query carries the owner and the kind, so nobody reaches someone else's
 * rows, or one kind through the other. A credit and its payments change only
 * while its row is locked, along with its sums.
 */
export abstract class CreditsService {
  protected abstract readonly kind: CreditKind;
  /** What the responses need besides the credit. */
  protected abstract readonly relations: FindOptionsRelations<BankCredit>;
  protected abstract notFound(): NotFoundException;

  protected constructor(
    protected readonly credits: Repository<BankCredit>,
    private readonly payments: Repository<BankCreditPayment>,
  ) {}

  protected async insert(userId: string, body: NewCredit): Promise<BankCredit> {
    const id = uuidV7();
    await this.credits
      .insert({
        ...columnsOf(body),
        id,
        userId,
        remainingPrincipal: body.amount,
        settledOn: body.date,
      })
      .catch(rejectBrokenRule);
    return this.get(userId, id);
  }

  protected paginate(
    query: SelectQueryBuilder<BankCredit>,
    status: LoanStatus | undefined,
    page: PageQueryDto,
  ): Promise<Page<BankCredit>> {
    if (status) {
      // Without the interest of today: it only grows from something owed.
      const comparison = status === LoanStatus.Paid ? '=' : '>';
      query.andWhere(`${CREDIT_BALANCE} ${comparison} 0`);
    }
    return paginate(query, page, 'date');
  }

  async get(userId: string, id: string): Promise<BankCredit> {
    const credit = await this.credits.findOne({
      where: { id, userId, ...ofKind(this.kind) },
      relations: this.relations,
    });
    if (!credit) throw this.notFound();
    return credit;
  }

  update(userId: string, id: string, body: CreditChanges): Promise<BankCredit> {
    return this.amend(userId, id, body, () => body);
  }

  /** Changes what `changesOf` takes from the body and the locked credit. */
  protected async amend(
    userId: string,
    id: string,
    body: object,
    changesOf: (credit: BankCredit) => CreditChanges,
  ): Promise<BankCredit> {
    if (Object.values(body).some((value) => value !== undefined)) {
      await this.change(
        userId,
        id,
        creditBelowPaid,
        async (manager, credit) => {
          await keepOldPayments(manager, credit);
          await manager
            .update(BankCredit, { id }, columnsOf(changesOf(credit)))
            .catch(rejectBrokenRule);
        },
      );
    }
    return this.get(userId, id);
  }

  /** Its payments go with it, by the foreign key. */
  async delete(userId: string, id: string): Promise<void> {
    await this.credits.manager.transaction(async (manager) => {
      const credit = await this.lock(manager, userId, id);
      await keepOldPayments(manager, credit);
      await manager.delete(BankCredit, { id });
    });
  }

  async addPayment(
    userId: string,
    creditId: string,
    body: CreateCreditPaymentDto,
  ): Promise<BankCreditPayment> {
    const id = uuidV7();
    await this.change(
      userId,
      creditId,
      paymentExceedsCredit,
      (manager, credit) => insertPayment(manager, credit, id, body),
    );
    return this.getPayment(id);
  }

  /** Pays all that is owed on a day. */
  async payOff(
    userId: string,
    creditId: string,
    { date, insuranceAmount = '0', ...payment }: CreditPayoffDto,
  ): Promise<BankCreditPayment> {
    const id = uuidV7();
    await this.change(
      userId,
      creditId,
      paymentExceedsCredit,
      async (manager, credit) => {
        if (date < credit.date) throw paymentBeforeCredit();
        const payments = await findPayments(manager, creditId);
        const sums = settle(
          credit,
          payments.filter((payment) => payment.date <= date),
        );
        // They were settled before, so only the types allow a null here.
        if (!sums) throw paymentExceedsCredit();
        const { remaining } = balanceOn(credit, sums, date);
        if (remaining === 0n) {
          throw badRequest(
            'Nothing is owed on that date',
            'CREDIT_ALREADY_PAID',
          );
        }
        const amount = remaining + toCents(withCents(insuranceAmount));
        await insertPayment(manager, credit, id, {
          amount: fromCents(amount),
          insuranceAmount,
          date,
          ...payment,
        });
      },
    );
    return this.getPayment(id);
  }

  async listPayments(
    userId: string,
    creditId: string,
    page: PageQueryDto,
  ): Promise<Page<BankCreditPayment>> {
    await this.get(userId, creditId);
    const query = this.payments
      .createQueryBuilder('payment')
      .leftJoinAndSelect('payment.savingsMovement', 'savings')
      .leftJoinAndSelect('savings.account', 'account')
      .where('payment.creditId = :creditId', { creditId });
    return paginate(query, page, 'date');
  }

  async deletePayment(
    userId: string,
    creditId: string,
    id: string,
  ): Promise<void> {
    // Without a payment, the later ones have more to cover, never less.
    await this.change(
      userId,
      creditId,
      paymentExceedsCredit,
      async (manager, credit) => {
        await keepOldPayments(manager, credit, id);
        const { affected } = await manager.delete(BankCreditPayment, {
          id,
          creditId,
        });
        if (!affected) throw paymentNotFound();
      },
    );
  }

  private async getPayment(id: string): Promise<BankCreditPayment> {
    const payment = await this.payments.findOne({
      where: { id },
      relations: { savingsMovement: { account: true } },
    });
    if (!payment) throw paymentNotFound();
    return payment;
  }

  private async lock(
    manager: EntityManager,
    userId: string,
    id: string,
  ): Promise<BankCredit> {
    const credit = await manager.findOne(BankCredit, {
      where: { id, userId, ...ofKind(this.kind) },
      lock: { mode: 'pessimistic_write' },
    });
    if (!credit) throw this.notFound();
    return credit;
  }

  /** Locks the credit, makes the change and works out its sums again. */
  private async change(
    userId: string,
    id: string,
    overpaid: () => Error,
    makeChange: (manager: EntityManager, credit: BankCredit) => Promise<void>,
  ): Promise<void> {
    await this.credits.manager.transaction(async (manager) => {
      const credit = await this.lock(manager, userId, id);
      await makeChange(manager, credit);

      const changed = await manager.findOneByOrFail(BankCredit, { id });
      const payments = await findPayments(manager, id);
      if (payments[0] && payments[0].date < changed.date) {
        throw paymentBeforeCredit();
      }
      const sums = settle(changed, payments);
      if (!sums) throw overpaid();
      await manager.update(BankCredit, { id }, sums);
    });
  }
}

/** TypeORM leaves out the undefined ones. */
const columnsOf = (body: CreditChanges) => ({
  bankId: body.bankId,
  creditCardId: body.creditCardId,
  hasTaxAmnesty: body.hasTaxAmnesty,
  overdueAfterDays: body.overdueAfterDays,
  overdueInterestRate: body.overdueInterestRate,
  rateChanges: body.rateChanges,
  amount: body.amount,
  interestRate: body.interestRate,
  lateInterestRate: body.lateInterestRate,
  term: body.term,
  termUnit: body.termUnit,
  installmentAmount: body.installmentAmount,
  insuranceAmount: body.insuranceAmount,
  principalPaymentDays: body.principalPaymentDays,
  extraPaymentEffect: body.extraPaymentEffect,
  date: body.date,
  firstPaymentDate: body.firstPaymentDate,
  affectsBalance: body.affectsBalance,
  description: body.description,
});

/**
 * Once a credit is paid in full, its old payments can't change or go. Checks one
 * payment, or all of them.
 */
async function keepOldPayments(
  manager: EntityManager,
  credit: BankCredit,
  paymentId?: string,
): Promise<void> {
  if (!isPaid(credit)) return;
  const hasOldPayment = await manager.existsBy(BankCreditPayment, {
    ...(paymentId !== undefined && { id: paymentId }),
    creditId: credit.id,
    createdAt: Not(isRecent()),
  });
  if (hasOldPayment) throw recordLocked();
}

const findPayments = (
  manager: EntityManager,
  creditId: string,
): Promise<BankCreditPayment[]> =>
  manager.find(BankCreditPayment, {
    where: { creditId },
    order: { date: 'ASC', id: 'ASC' },
  });

/** Splits the payment and saves it. */
async function insertPayment(
  manager: EntityManager,
  credit: BankCredit,
  id: string,
  body: CreateCreditPaymentDto,
): Promise<void> {
  const cents = (amount = '0') => toCents(withCents(amount));
  const amount = cents(body.amount);
  const principal = cents(body.principalAmount);
  const lateInterest = body.lateInterestAmount ?? null;
  const rest = amount - principal - cents(lateInterest ?? '0');
  const usual = toCents(credit.insuranceAmount);
  const insurance =
    body.insuranceAmount === undefined
      ? min(usual, rest)
      : cents(body.insuranceAmount);
  if (rest < 0n || insurance > rest) {
    throw badRequest(
      'The parts of the payment are more than its amount',
      'INVALID_PAYMENT_PARTS',
    );
  }
  if (principal > 0n && !allowsPrincipalOn(credit, body.date)) {
    throw badRequest(
      'The bank does not take payments to the principal on that day',
      'PRINCIPAL_PAYMENT_NOT_ALLOWED',
    );
  }
  await manager.insert(BankCreditPayment, {
    id,
    creditId: credit.id,
    amount: fromCents(amount),
    principalAmount: fromCents(principal),
    insuranceAmount: fromCents(insurance),
    lateInterestAmount: lateInterest,
    date: body.date,
    description: body.description ?? null,
  });
  const account = payingAccountOf(body);
  if (account) {
    await payFromSavings(
      manager,
      credit.userId,
      account,
      { bankCreditPaymentId: id },
      body,
    );
  }
}

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);

function rejectBrokenRule(error: unknown): never {
  if (violates(error, CREDIT_BANK_KEY)) {
    throw badRequest('Bank not found', 'BANK_NOT_FOUND');
  }
  if (violates(error, CREDIT_CARD_KEY)) {
    throw badRequest('Credit card not found', 'CREDIT_CARD_NOT_FOUND');
  }
  if (violates(error, CREDIT_PAYMENT_DATE_CHECK)) {
    throw badRequest(
      'First payment date is before the credit date',
      'INVALID_PAYMENT_DATE',
    );
  }
  if (violates(error, CREDIT_TERM_CHECK)) {
    throw badRequest('Term must be 40 years or less', 'INVALID_TERM');
  }
  if (violates(error, CREDIT_INSURANCE_CHECK)) {
    throw badRequest(
      'Insurance must be less than the installment',
      'INVALID_INSURANCE_AMOUNT',
    );
  }
  throw error;
}
