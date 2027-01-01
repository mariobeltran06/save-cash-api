import { TokenService } from '@nestjs/authentication';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankAccountsService } from '../src/bank-accounts/bank-accounts.service.js';
import { BankCreditsService } from '../src/bank-credits/bank-credits.service.js';
import { CreditAttachmentsService } from '../src/bank-credits/credit-attachments.service.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { configureApp } from '../src/configure-app.js';
import { CardPaymentType } from '../src/credit-cards/card-enums.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import { InvestmentsService } from '../src/investments/investments.service.js';
import {
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { LoansService } from '../src/loans/loans.service.js';
import { PawnsService } from '../src/pawns/pawns.service.js';
import { recordDue } from '../src/recurring-transactions/record-due.js';
import { RecurringFrequency } from '../src/recurring-transactions/recurring-enums.js';
import { RecurringTransactionsService } from '../src/recurring-transactions/recurring-transactions.service.js';
import {
  AccountType,
  SavingsMovementType,
} from '../src/savings/savings-enums.js';
import { SavingsGoalsService } from '../src/savings/savings-goals.service.js';
import { checkMoney } from '../src/savings/savings-ledger.js';
import { SavingsMovement } from '../src/savings/savings-movement.entity.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TermDepositsService } from '../src/term-deposits/term-deposits.service.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';

const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const FAILURE = new Error('connection lost');
const DATE = '2026-02-01';
const MONEY = { amount: '50', date: DATE };
const CREDIT = {
  bankId: 'banco-agricola',
  amount: '500',
  interestRate: '0',
  term: 10,
  date: DATE,
  firstPaymentDate: '2026-03-01',
};
const LOAN = {
  direction: LoanDirection.Borrowed,
  person: { firstName: 'Rosa', lastName: 'Pérez' },
  amount: '500',
  installmentAmount: '50',
  frequency: LoanFrequency.Monthly,
  date: DATE,
  firstPaymentDate: '2026-03-01',
};
const LOAN_PAYMENT = { ...MONEY, type: LoanMovementType.Payment };
const CARD = {
  bankId: 'banco-agricola',
  name: 'Visa',
  creditLimit: '500',
  interestRate: '36',
  closingDay: 5,
  paymentDay: 25,
  initialBalance: '100',
  date: DATE,
};
const ACCOUNT = {
  bankId: 'banco-agricola',
  name: 'Ahorro',
  initialBalance: '500',
  date: DATE,
};
const CHECKING = { ...ACCOUNT, type: AccountType.Checking as const };
const RENT = {
  type: TransactionType.Expense,
  name: 'Alquiler',
  amount: '50',
  frequency: RecurringFrequency.Monthly,
  startDate: '2026-03-01',
};
const NOT_FOUND = { status: 404 };

/**
 * What hardly ever happens: a query fails for a reason that isn't a rule of
 * ours, or another request deletes something between two queries.
 */
describe('Database failures (e2e)', () => {
  let app: INestApplication<App>;
  let ana: User;
  let token: string;

  const get = (path: string) =>
    request(app.getHttpServer())
      .get(`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(async () => {
    vi.setSystemTime('2026-02-15T12:00:00Z');
    const users = app.get(DataSource).getRepository(User);
    await users.deleteAll();
    ana = await users.save({
      name: 'ana',
      email: 'ana@example.com',
      passwordHash: '-',
    });
    token = (await app.get(TokenService).issue(ana.id)).accessToken;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  // If not, it would answer a 400 about something that the user did right.
  it.each<[string, 'insert' | 'save', () => Promise<unknown>]>([
    [
      'a category',
      'save',
      () =>
        app
          .get(CategoriesService)
          .create(ana.id, { type: TransactionType.Expense, name: 'Casa' }),
    ],
    [
      'an expense',
      'insert',
      () =>
        app
          .get(TransactionsService)
          .create(ana.id, { ...MONEY, type: TransactionType.Expense }),
    ],
    [
      'a recurring expense',
      'insert',
      () => app.get(RecurringTransactionsService).create(ana.id, RENT),
    ],
    ['a loan', 'insert', () => app.get(LoansService).create(ana.id, LOAN)],
    [
      'a bank credit',
      'insert',
      () => app.get(BankCreditsService).create(ana.id, CREDIT),
    ],
    [
      'a credit card',
      'insert',
      () => app.get(CreditCardsService).create(ana.id, CARD),
    ],
    [
      'a pawn',
      'insert',
      () =>
        app
          .get(PawnsService)
          .create(ana.id, { ...MONEY, item: 'x', dueDate: '2026-03-01' }),
    ],
    [
      'a savings account',
      'insert',
      () => app.get(SavingsService).create(ana.id, ACCOUNT),
    ],
    [
      'a term deposit',
      'insert',
      () =>
        app.get(TermDepositsService).create(ana.id, {
          ...MONEY,
          bankId: 'banco-agricola',
          interestRate: '5',
          term: 30,
        }),
    ],
  ])('says why it could not save %s', async (_, method, save) => {
    vi.spyOn(EntityManager.prototype, method).mockRejectedValueOnce(FAILURE);
    await expect(save()).rejects.toBe(FAILURE);
  });

  it('says why it could not save the payment of a loan', async () => {
    const loans = app.get(LoansService);
    const { id } = await loans.create(ana.id, LOAN);
    vi.spyOn(EntityManager.prototype, 'insert').mockRejectedValueOnce(FAILURE);
    await expect(loans.addMovement(ana.id, id, LOAN_PAYMENT)).rejects.toBe(
      FAILURE,
    );
  });

  it('does not find a payment that is deleted right after it', async () => {
    const credits = app.get(BankCreditsService);
    const loans = app.get(LoansService);
    const cards = app.get(CreditCardsService);
    const savings = app.get(SavingsService);
    const credit = await credits.create(ana.id, CREDIT);
    const loan = await loans.create(ana.id, LOAN);
    const card = await cards.create(ana.id, CARD);
    const account = await savings.create(ana.id, ACCOUNT);

    const type = CardPaymentType.Other;
    for (const pay of [
      () => credits.addPayment(ana.id, credit.id, MONEY),
      () => loans.addMovement(ana.id, loan.id, LOAN_PAYMENT),
      () => cards.addPayment(ana.id, card.id, { ...MONEY, type }),
    ]) {
      vi.spyOn(Repository.prototype, 'findOne').mockResolvedValueOnce(null);
      await expect(pay()).rejects.toMatchObject(NOT_FOUND);
    }
    vi.spyOn(Repository.prototype, 'findOneBy').mockResolvedValueOnce(null);
    const deposit = { ...MONEY, type: SavingsMovementType.Deposit };
    await expect(
      savings.addMovement(ana.id, account.id, deposit),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it('does not change the receipt of a payment that was just deleted', async () => {
    const credits = app.get(BankCreditsService);
    const { id } = await credits.create(ana.id, CREDIT);
    const payment = await credits.addPayment(ana.id, id, MONEY);
    vi.spyOn(SelectQueryBuilder.prototype, 'getOne').mockResolvedValueOnce(
      null,
    );
    await expect(
      app.get(CreditAttachmentsService).detach(ana.id, id, payment.id),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it('does not find an account or a card without its sums', async () => {
    const cards = app.get(CreditCardsService);
    const savings = app.get(SavingsService);
    const banks = app.get(BankAccountsService);
    const card = await cards.create(ana.id, CARD);
    const account = await savings.create(ana.id, ACCOUNT);
    const checking = await banks.create(ana.id, CHECKING);

    for (const service of [cards, savings, banks]) {
      vi.spyOn(service, 'sumsOf').mockResolvedValue(new Map());
    }
    for (const path of [
      `/credit-cards/${card.id}`,
      `/savings-accounts/${account.id}`,
      `/bank-accounts/${checking.id}`,
    ]) {
      expect((await get(path)).status).toBe(404);
    }
    const goals = app.get(SavingsGoalsService);
    expect(await goals.moneyOf(ana.id, account.id, DATE)).toMatchObject({
      balance: '0.00',
    });

    vi.spyOn(EntityManager.prototype, 'query').mockResolvedValueOnce([]);
    const type = CardPaymentType.Total;
    await expect(
      cards.addPayment(ana.id, card.id, { type, date: DATE }),
    ).rejects.toMatchObject(NOT_FOUND);
    const { manager } = app.get(DataSource);
    expect(await checkMoney(manager, UNKNOWN)).toEqual({ hasMoney: false });
  });

  it('does not find the movements of an investment that is just deleted', async () => {
    const investments = app.get(InvestmentsService);
    const { id } = await investments.create(ana.id, { ...MONEY, name: 'x' });
    // The changes use a manager of their own, and only the answers use this.
    vi.spyOn(app.get(DataSource).manager, 'find').mockResolvedValue([]);

    // Later, because the clock is stopped and two ids would have no order.
    const later = { ...MONEY, date: '2026-02-02' };
    await expect(
      investments.contribute(ana.id, id, later),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      investments.listMovements(ana.id, id, { limit: 20 }),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  describe('with a recurring expense that is due', () => {
    let bankAccountId: string;

    const recorded = async () =>
      (await app.get(TransactionsService).list(ana.id, { limit: 20 })).items;

    beforeEach(async () => {
      const account = await app
        .get(BankAccountsService)
        .create(ana.id, CHECKING);
      bankAccountId = account.id;
      await app
        .get(RecurringTransactionsService)
        .create(ana.id, { ...RENT, bankAccountId });
      vi.setSystemTime('2026-03-01T12:00:00Z');
      token = (await app.get(TokenService).issue(ana.id)).accessToken;
    });

    it('answers the request even if it cannot be recorded', async () => {
      const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
      const { manager } = app.get(DataSource);
      vi.spyOn(manager, 'transaction').mockRejectedValueOnce(FAILURE);

      expect((await get('/users/me')).status).toBe(200);
      expect(log).toHaveBeenCalledWith(FAILURE);
      expect(await recorded()).toEqual([]);

      // The next request tries again.
      await get('/users/me');
      expect(await recorded()).toHaveLength(1);
    });

    it('records nothing if its account fails for another reason', async () => {
      const { manager } = app.get(DataSource);
      const real = Reflect.get(EntityManager.prototype, 'insert');
      vi.spyOn(EntityManager.prototype, 'insert').mockImplementation(function (
        this: EntityManager,
        ...values
      ) {
        if (values[0] === SavingsMovement) return Promise.reject(FAILURE);
        return Reflect.apply(real, this, values);
      });

      await expect(recordDue(manager, ana.id)).rejects.toBe(FAILURE);
      expect(await recorded()).toEqual([]);
    });

    it('records it without the account if that was just deleted', async () => {
      vi.spyOn(EntityManager.prototype, 'findOneBy').mockResolvedValueOnce(
        null,
      );
      await recordDue(app.get(DataSource).manager, ana.id);

      expect(await recorded()).toMatchObject([
        { amount: '50.00', accountIssue: null, savingsMovement: null },
      ]);
    });
  });
});
