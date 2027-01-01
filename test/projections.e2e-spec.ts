import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { CardPaymentType } from '../src/credit-cards/card-enums.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import {
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { LoansService } from '../src/loans/loans.service.js';
import { PawnsService } from '../src/pawns/pawns.service.js';
import { BalanceProjectionDto } from '../src/projections/dto/balance-projection.dto.js';
import { ProjectionsService } from '../src/projections/projections.service.js';
import { recordDue } from '../src/recurring-transactions/record-due.js';
import { RecurringFrequency } from '../src/recurring-transactions/recurring-enums.js';
import { RecurringTransactionsService } from '../src/recurring-transactions/recurring-transactions.service.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TaxDebtsService } from '../src/tax-debts/tax-debts.service.js';
import { CreateTransactionDto } from '../src/transactions/dto/create-transaction.dto.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/projections/balance';
const { Expense, Income } = TransactionType;
const SALARY = {
  type: Income,
  name: 'Salario',
  amount: '800',
  frequency: RecurringFrequency.Monthly,
  startDate: '2026-03-01',
};
const LENT = {
  direction: LoanDirection.Lent,
  person: { firstName: 'Rosa', lastName: 'Pérez' },
  amount: '200',
  installmentAmount: '20',
  frequency: LoanFrequency.Monthly,
  date: '2026-02-01',
  firstPaymentDate: '2026-03-15',
};

describe('Projections (e2e)', () => {
  let app: INestApplication<App>;
  let ana: User;
  let anaToken: string;

  const get = (query = '', token = anaToken): Promise<Response> =>
    request(app.getHttpServer())
      .get(PATH + query)
      .set('Authorization', `Bearer ${token}`);
  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    return [user, (await app.get(TokenService).issue(user.id)).accessToken];
  };
  const setToday = (day: string) => vi.setSystemTime(`${day}T12:00:00Z`);

  const project = async (months: number): Promise<BalanceProjectionDto> => {
    const query = { months, limit: 100 };
    return (await app.get(ProjectionsService).projectBalance(ana.id, query))
      .data;
  };
  const record = (
    type: TransactionType,
    amount: string,
    date: string,
    more: Partial<CreateTransactionDto> = {},
  ) =>
    app
      .get(TransactionsService)
      .create(ana.id, { type, amount, date, ...more });
  const repeat = (changes: object) =>
    app
      .get(RecurringTransactionsService)
      .create(ana.id, { ...SALARY, ...changes });
  const addCard = (initialBalance: string) =>
    app.get(CreditCardsService).create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Visa Oro',
      creditLimit: '1500',
      interestRate: '36',
      closingDay: 5,
      paymentDay: 25,
      initialBalance,
      date: '2026-02-01',
    });
  const addSavings = (initialBalance: string) =>
    app.get(SavingsService).create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Ahorro',
      initialBalance,
      date: '2025-12-01',
    });

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setToday('2026-02-03');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('adds what is fixed and takes the installments of each month', async () => {
    await record(Income, '500', '2026-02-02');
    await repeat({});
    await repeat({ type: Expense, name: 'Alquiler', amount: '600' });
    await repeat({ name: 'Otro', isPaused: true }).then(({ id }) =>
      app
        .get(RecurringTransactionsService)
        .update(ana.id, id, { isPaused: true }),
    );
    await app.get(TaxDebtsService).create(ana.id, {
      amount: '1800',
      hasTaxAmnesty: true,
      installments: 12,
      date: '2026-02-01',
      firstPaymentDate: '2026-03-10',
    });

    const response = await get();
    const { data, meta } =
      response.body as SuccessEnvelope<BalanceProjectionDto>;
    expect(response.status).toBe(200);
    expect(meta).toMatchObject({ limit: 20, hasMore: false });
    expect(data).toMatchObject({
      currentBalance: '500.00',
      finalBalance: '1100.00',
      averageMonths: 0,
      averageExpense: '0.00',
    });
    expect(data?.months).toHaveLength(13);
    expect(data?.months[0]).toMatchObject({
      month: '2026-02',
      balance: '500.00',
    });
    expect(data?.months[1]).toEqual({
      month: '2026-03',
      previousBalance: '500.00',
      income: '800.00',
      expense: '600.00',
      estimatedIncome: '0.00',
      estimatedExpense: '0.00',
      loansIn: '0.00',
      loansOut: '150.00',
      initialBalances: '0.00',
      savingsDeposits: '0.00',
      savingsWithdrawals: '0.00',
      balance: '550.00',
    });
  });

  it('completes the average, and counts nothing twice', async () => {
    const savings = await addSavings('2000');
    for (const month of ['2025-12', '2026-01']) {
      // By hand, before it was recurring.
      await record(Income, '780', `${month}-01`, { description: 'Salario' });
      await record(Expense, '100', `${month}-10`);
      await record(Expense, '900', `${month}-11`, {
        savingsAccountId: savings.id,
      });
    }
    await record(Expense, '60', '2026-01-20');
    await record(Expense, '30', '2026-02-02');
    await record(Expense, '200', '2026-03-20');
    await repeat({});

    const { months, ...totals } = await project(2);
    expect(totals).toMatchObject({
      averageMonths: 2,
      averageIncome: '0.00',
      averageExpense: '130.00',
    });
    expect(
      months.map(({ income, expense, estimatedExpense }) => [
        income,
        expense,
        estimatedExpense,
      ]),
    ).toEqual([
      ['0.00', '130.00', '100.00'],
      ['800.00', '200.00', '0.00'],
      ['800.00', '130.00', '130.00'],
    ]);
  });

  it('matches the summary once it all happens', async () => {
    const savings = await addSavings('70');
    const card = await addCard('200');
    await record(Expense, '80', '2026-02-02', { creditCardId: card.id });
    await repeat({});
    const expense = { type: Expense, name: 'Gas', amount: '50' };
    await repeat({ ...expense, savingsAccountId: savings.id });
    await repeat({ ...expense, creditCardId: card.id });
    const loan = await app.get(LoansService).create(ana.id, LENT);
    await app
      .get(LoansService)
      .create(ana.id, { ...LENT, affectsBalance: false });
    await app.get(PawnsService).create(ana.id, {
      item: 'Laptop',
      amount: '100',
      interestRate: '10',
      date: '2026-02-01',
      dueDate: '2026-04-20',
    });

    const { months } = await project(2);
    // In February, the money lent and the initial debt of the card.
    expect(months.map(({ loansIn, loansOut }) => [loansIn, loansOut])).toEqual([
      ['100.00', '400.00'],
      ['20.00', '0.00'],
      ['20.00', '130.00'],
    ]);
    // In April the account can't pay it any more.
    expect(months.map((month) => month.savingsWithdrawals)).toEqual([
      '0.00',
      '50.00',
      '0.00',
    ]);

    setToday('2026-02-25');
    await app.get(CreditCardsService).addPayment(ana.id, card.id, {
      type: CardPaymentType.Total,
      date: '2026-02-25',
    });
    setToday('2026-03-31');
    await recordDue(app.get(DataSource).manager, ana.id);
    await app.get(LoansService).addMovement(ana.id, loan.id, {
      type: LoanMovementType.Payment,
      amount: '20',
      date: '2026-03-15',
    });
    for (const month of months.slice(0, 2)) {
      expect(month).toMatchObject({
        balance: (await monthTotals(app, ana.id, month.month)).balance,
      });
    }
  });

  it('goes page by page, and only with what is from the user', async () => {
    await record(Income, '500', '2026-02-02');
    const [, luisToken] = await signUp('luis');

    const first = await get('?months=2&limit=2');
    const { data, meta } = first.body as SuccessEnvelope<BalanceProjectionDto>;
    expect(data?.months.map(({ month }) => month)).toEqual([
      '2026-02',
      '2026-03',
    ]);
    const cursor = meta?.nextCursor ?? '';
    const next = await get(`?months=2&limit=2&cursor=${cursor}`);
    expect(next.body).toMatchObject({
      data: { finalBalance: '500.00', months: [{ month: '2026-04' }] },
      meta: { hasMore: false },
    });

    const luis = await get('', luisToken);
    expect(luis.body).toMatchObject({ data: { finalBalance: '0.00' } });
    expect((await get('?months=61')).status).toBe(400);
    expect((await get('', 'x')).status).toBe(401);
  });
});
