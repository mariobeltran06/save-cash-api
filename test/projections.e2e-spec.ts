import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { BankCreditsService } from '../src/bank-credits/bank-credits.service.js';
import { BankAccountsService } from '../src/bank-accounts/bank-accounts.service.js';
import { ExtraFinancingsService } from '../src/extra-financings/extra-financings.service.js';
import { InvestmentsService } from '../src/investments/investments.service.js';
import { CardPaymentType } from '../src/credit-cards/card-enums.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import {
  InterestPeriod,
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { LoansService } from '../src/loans/loans.service.js';
import { PawnsService } from '../src/pawns/pawns.service.js';
import { BalanceProjectionDto } from '../src/projections/dto/balance-projection.dto.js';
import { DebtsProjectionDto } from '../src/projections/dto/debts-projection.dto.js';
import { InvestmentsProjectionDto } from '../src/projections/dto/investments-projection.dto.js';
import { SavingsProjectionDto } from '../src/projections/dto/savings-projection.dto.js';
import { WhatIfQueryDto } from '../src/projections/dto/what-if-query.dto.js';
import { WhatIfDto } from '../src/projections/dto/what-if.dto.js';
import { ProjectionsService } from '../src/projections/projections.service.js';
import { WhatIfService } from '../src/projections/what-if.service.js';
import { recordDue } from '../src/recurring-transactions/record-due.js';
import { RecurringFrequency } from '../src/recurring-transactions/recurring-enums.js';
import { RecurringTransactionsService } from '../src/recurring-transactions/recurring-transactions.service.js';
import {
  AccountType,
  SavingsMovementType,
} from '../src/savings/savings-enums.js';
import { progressOf } from '../src/savings/savings-goal-progress.js';
import { SavingsGoalsService } from '../src/savings/savings-goals.service.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TaxDebtsService } from '../src/tax-debts/tax-debts.service.js';
import { DepositTermUnit } from '../src/term-deposits/deposit-enums.js';
import { TermDepositsService } from '../src/term-deposits/term-deposits.service.js';
import { CreateTransactionDto } from '../src/transactions/dto/create-transaction.dto.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/projections/';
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

  const get = (query = 'balance', token = anaToken): Promise<Response> =>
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

    const first = await get('balance?months=2&limit=2');
    const { data, meta } = first.body as SuccessEnvelope<BalanceProjectionDto>;
    expect(data?.months.map(({ month }) => month)).toEqual([
      '2026-02',
      '2026-03',
    ]);
    const cursor = meta?.nextCursor ?? '';
    const next = await get(`balance?months=2&limit=2&cursor=${cursor}`);
    expect(next.body).toMatchObject({
      data: { finalBalance: '500.00', months: [{ month: '2026-04' }] },
      meta: { hasMore: false },
    });

    const luis = await get(undefined, luisToken);
    expect(luis.body).toMatchObject({ data: { finalBalance: '0.00' } });
    expect((await get('balance?months=61')).status).toBe(400);
    expect((await get(undefined, 'x')).status).toBe(401);
  });

  it('pays today what is overdue, and what is left of a pawn', async () => {
    await app.get(BankCreditsService).create(ana.id, {
      bankId: 'banco-agricola',
      amount: '300',
      interestRate: '0',
      term: 3,
      date: '2025-12-01',
      firstPaymentDate: '2026-01-15',
      affectsBalance: true,
    });
    const { pawn } = await app.get(PawnsService).create(ana.id, {
      item: 'Laptop',
      amount: '200',
      date: '2026-02-01',
      dueDate: '2026-03-20',
    });
    await app
      .get(PawnsService)
      .addPayment(ana.id, pawn.id, { amount: '50', date: '2026-02-02' });

    const { months } = await project(2);
    // February: the installments of January and February, and the 50.00 paid.
    expect(months.map(({ loansOut }) => loansOut)).toEqual([
      '250.00',
      '250.00',
      '0.00',
    ]);
  });

  it('keeps an account that nobody moves as it is', async () => {
    await addSavings('1000');
    const response = await get('savings?months=1');
    expect(response.body).toMatchObject({
      data: {
        currentTotal: '1000.00',
        finalTotal: '1000.00',
        accounts: [{ monthlySaving: '0.00', finalBalance: '1000.00' }],
      },
    });
  });

  it('projects the savings as their goals do, and the term deposits', async () => {
    const savings = await addSavings('1000');
    const { id } = savings;
    const choice = { savingsAccountId: id };
    await app.get(SavingsService).update(ana.id, id, {
      interestRate: '12',
      interestPeriod: InterestPeriod.Yearly,
    });
    for (const date of ['2025-12-10', '2026-01-10', '2026-02-02']) {
      await app.get(SavingsService).addMovement(ana.id, id, {
        type: SavingsMovementType.Deposit,
        amount: '100',
        date,
      });
    }
    // None of these happens each month, so they don't change the pace.
    const deposits = app.get(TermDepositsService);
    const deposit = {
      bankId: 'banco-agricola',
      amount: '365',
      interestRate: '10',
      term: 100,
      termUnit: DepositTermUnit.Days,
      date: '2026-01-01',
    };
    await deposits.create(ana.id, { ...deposit, ...choice });
    const investment = await app.get(InvestmentsService).create(ana.id, {
      name: 'Fondo',
      amount: '200',
      date: '2026-01-02',
      ...choice,
    });
    await app.get(InvestmentsService).withdraw(ana.id, investment.id, {
      totalValue: '200',
      amount: '65',
      date: '2026-01-03',
      ...choice,
    });
    const goal = await app.get(SavingsGoalsService).create(ana.id, id, {
      name: 'Viaje',
      amount: '5000',
      targetDate: '2026-04-30',
    });
    // Someone else's, and one that isn't of savings.
    const [luis] = await signUp('luis');
    await deposits.create(luis.id, { ...deposit, isPreexisting: true });
    await app.get(BankAccountsService).create(ana.id, {
      type: AccountType.Checking,
      bankId: 'banco-agricola',
      name: 'Corriente',
      initialBalance: '700',
      date: '2026-01-01',
    });

    const response = await get('savings?months=2');
    expect(response.status).toBe(200);
    const { data } = response.body as SuccessEnvelope<SavingsProjectionDto>;
    expect(data).toMatchObject({
      currentTotal: '1165.00',
      monthlySaving: '100.00',
    });
    expect(data?.months.map(({ termDeposits }) => termDeposits)).toEqual([
      '365.00',
      '365.00',
      // On April 11.
      '375.00',
    ]);
    const last = data?.months[2];
    expect(last?.total).toBe(data?.finalTotal);
    // From the 3rd to the 30th there are 2.9 months.
    expect(last?.saved).toBe('290.00');
    const money = await app
      .get(SavingsGoalsService)
      .moneyOf(ana.id, id, '2026-02-03');
    expect(last?.savingsAccounts).toBe(
      progressOf(goal, money, '2026-02-03').projectedBalance,
    );
    expect(data?.accounts).toEqual([
      {
        id,
        name: 'Ahorro',
        bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
        currentBalance: '800.00',
        monthlySaving: '100.00',
        saved: '290.00',
        interest: expect.any(String) as string,
        finalBalance: last?.savingsAccounts,
      },
    ]);
    expect(data?.deposits).toMatchObject([
      {
        dueDate: '2026-04-11',
        currentAmount: '365.00',
        interest: '10.00',
        finalAmount: '375.00',
      },
    ]);
  });

  it('projects the investments in three cases, all or only one', async () => {
    setToday('2026-02-28');
    // The one of `beforeEach` has expired by then.
    anaToken = (await app.get(TokenService).issue(ana.id)).accessToken;
    const investments = app.get(InvestmentsService);
    const add = (name: string, amount: string, date = '2025-01-01') =>
      investments.create(ana.id, { name, amount, date });
    const fund = await add('Fondo', '1000');
    const shares = await add('Acciones', '500', '2025-01-02');
    await investments.contribute(ana.id, shares.id, {
      amount: '300',
      date: '2026-01-15',
    });
    const closed = await add('Otra', '900');
    await investments.withdraw(ana.id, closed.id, {
      totalValue: '950',
      date: '2026-02-01',
    });

    const all = await get('investments?annualReturn=8');
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({
      data: { currentValue: '1800.00', monthlyContribution: '100.00' },
    });
    const mixed = await get(
      `investments?annualReturn=8&returns=${fund.id}:0&returns=${shares.id}:20.5&margin=0`,
    );
    const { data: both } =
      mixed.body as SuccessEnvelope<InvestmentsProjectionDto>;
    expect(both?.investments).toMatchObject([
      {
        name: 'Fondo',
        currentValue: '1000.00',
        final: { expected: { value: '1000.00', gain: '0.00' } },
      },
      {
        name: 'Acciones',
        monthlyContribution: '100.00',
        annualReturns: { expected: '20.50' },
        final: { contributed: '1200.00' },
      },
    ]);
    const shareGain = both?.investments[1]?.final.expected.gain;
    expect(Number(shareGain)).toBeGreaterThan(164);
    expect(both?.final.expected.gain).toBe(shareGain);

    const query = `investments?annualReturn=8&investmentId=${fund.id}`;
    const one = await get(query);
    const { data } = one.body as SuccessEnvelope<InvestmentsProjectionDto>;
    expect(data).toMatchObject({
      currentValue: '1000.00',
      monthlyContribution: '0.00',
      annualReturns: { low: '3.00', expected: '8.00', high: '13.00' },
      final: {
        month: '2027-02',
        contributed: '0.00',
        low: { value: '1030.00', gain: '30.00' },
        expected: { value: '1080.00', gain: '80.00' },
        high: { value: '1130.00', gain: '130.00' },
      },
    });
    expect(data?.months).toHaveLength(13);
    expect(data?.months.at(-1)).toEqual(data?.final);

    const [, luisToken] = await signUp('luis');
    expect((await get(query, luisToken)).status).toBe(404);
  });

  it('rejects a return that is not valid or has no investment', async () => {
    const id = '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52';
    const status = async (query: string) =>
      (await get(`investments${query}`)).status;
    expect(await status('')).toBe(400);
    expect(await status(`?annualReturn=8&returns=${id}:101`)).toBe(400);
    expect(
      await status(`?annualReturn=8&returns=${id}:1&returns=${id}:2`),
    ).toBe(400);
    expect(await status(`?annualReturn=8&returns=${id}:12`)).toBe(404);
  });

  it('ends every kind of debt, the soonest first', async () => {
    const borrowed = {
      ...LENT,
      direction: LoanDirection.Borrowed,
      amount: '100',
      installmentAmount: '50',
    };
    const loans = app.get(LoansService);
    await loans.create(ana.id, LENT);
    const loan = await loans.create(ana.id, {
      ...borrowed,
      affectsBalance: false,
      description: 'Para la moto',
    });
    const paid = await loans.create(ana.id, borrowed);
    await loans.addMovement(ana.id, paid.id, {
      type: LoanMovementType.Payment,
      amount: '100',
      date: '2026-02-02',
    });
    await signUp('luis');
    await loans.create(ana.id, {
      ...borrowed,
      person: undefined,
      email: 'luis@example.com',
      firstPaymentDate: '2026-05-15',
    });
    const terms = {
      amount: '300',
      interestRate: '0',
      term: 3,
      date: '2026-02-01',
    };
    const credit = {
      ...terms,
      bankId: 'banco-agricola',
      firstPaymentDate: '2026-02-10',
    };
    const credits = app.get(BankCreditsService);
    await credits.create(ana.id, { ...credit, insuranceAmount: '5' });
    const settled = await credits.create(ana.id, credit);
    await credits.addPayment(ana.id, settled.id, {
      amount: '300',
      date: '2026-02-02',
    });
    const card = await addCard('200');
    await addCard('0');
    await app
      .get(ExtraFinancingsService)
      .create(ana.id, { ...terms, creditCardId: card.id });
    await app.get(TaxDebtsService).create(ana.id, {
      amount: '1800',
      hasTaxAmnesty: true,
      installments: 12,
      date: '2026-02-01',
      firstPaymentDate: '2026-03-10',
    });
    const pawns = app.get(PawnsService);
    const { pawn } = await pawns.create(ana.id, {
      item: 'Laptop',
      amount: '100',
      interestRate: '10',
      date: '2026-02-01',
      dueDate: '2026-03-20',
    });
    // 10.00 of it is the interest of February.
    await pawns.addPayment(ana.id, pawn.id, {
      amount: '60',
      date: '2026-02-02',
    });

    const response = await get('debts?months=2');
    expect(response.status).toBe(200);
    const { data, meta } = response.body as SuccessEnvelope<DebtsProjectionDto>;
    expect(meta).toMatchObject({ hasMore: false });
    expect(
      data?.debts.map(({ type, name, principal, interest, payoffDate }) => [
        type,
        name,
        principal,
        interest,
        payoffDate,
      ]),
    ).toEqual([
      ['credit_card', 'Visa Oro', '200.00', '0.00', '2026-02-25'],
      ['pawn', 'Laptop', '50.00', '5.00', '2026-03-20'],
      ['bank_credit', 'Banco Agrícola', '300.00', '0.00', '2026-04-10'],
      ['loan', 'Rosa Pérez', '100.00', '0.00', '2026-04-15'],
      ['extra_financing', 'Visa Oro', '300.00', '0.00', '2026-04-25'],
      ['loan', 'luis@example.com', '100.00', '0.00', '2026-06-15'],
      ['tax_debt', 'Hacienda', '1800.00', '0.00', '2027-02-10'],
    ]);
    expect(data?.debts[3]).toMatchObject({
      id: loan.id,
      description: 'Para la moto',
      paymentsLeft: 2,
    });
    expect(data).toMatchObject({
      principal: '2850.00',
      interest: '5.00',
      insurance: '15.00',
      total: '2870.00',
      payoffDate: '2027-02-10',
    });
    expect(data?.months).toHaveLength(3);
    expect(data?.months[1]).toEqual({
      month: '2026-03',
      paid: '460.00',
      principal: '450.00',
      interest: '5.00',
      insurance: '5.00',
      remaining: '2000.00',
      debtsLeft: 5,
    });
  });

  it('pays the cards with what the user says, and sees what never ends', async () => {
    const card = await addCard('200');
    const query = `debts?months=1&cardPayments=${card.id}:`;
    const debtsOf = async (path: string) =>
      ((await get(path)).body as SuccessEnvelope<DebtsProjectionDto>).data;

    const slow = await debtsOf(`${query}100`);
    expect(slow?.debts[0]).toMatchObject({
      paymentsLeft: 3,
      payoffDate: '2026-04-25',
    });
    expect(Number(slow?.interest)).toBeGreaterThan(0);

    await app.get(LoansService).create(ana.id, {
      ...LENT,
      direction: LoanDirection.Borrowed,
      interestRate: '10',
      interestPeriod: InterestPeriod.Monthly,
    });
    const never = await debtsOf('debts?months=1');
    expect(never).toMatchObject({
      principal: '400.00',
      interest: null,
      insurance: null,
      total: null,
      payoffDate: null,
      debts: [
        { type: 'credit_card', total: '200.00' },
        { type: 'loan', total: null, paymentsLeft: null, payoffDate: null },
      ],
    });
    // 20.00 a month are only the interest.
    expect(never?.months[1]).toMatchObject({
      paid: '20.00',
      remaining: '200.00',
      debtsLeft: 1,
    });

    const [, luisToken] = await signUp('luis');
    expect((await get(`${query}100`, luisToken)).status).toBe(404);
    expect((await get(`${query}0`)).status).toBe(400);
  });

  it('has nothing to pay without debts', async () => {
    expect((await get('debts')).body).toMatchObject({
      data: {
        principal: '0.00',
        interest: '0.00',
        total: '0.00',
        payoffDate: null,
        debts: [],
      },
    });
  });

  describe('what if', () => {
    const whatIf = async (query: string) => {
      const response = await get(`what-if?${query}`);
      expect(response.status).toBe(200);
      return (response.body as SuccessEnvelope<WhatIfDto>).data;
    };
    const borrow = (changes: object = {}) =>
      app.get(LoansService).create(ana.id, {
        ...LENT,
        direction: LoanDirection.Borrowed,
        ...changes,
      });
    const change = (without: string, after: string, difference: string) => ({
      without,
      with: after,
      difference,
    });

    it('moves what is saved from the balance to the account', async () => {
      const account = await addSavings('100');
      await addSavings('40');
      await record(Income, '900', '2026-02-02');
      const data = await whatIf(`months=2&extraSavings=${account.id}:50`);
      // 25 of the 30 days of February are left: 41.67.
      expect(data?.months).toEqual([
        {
          month: '2026-02',
          balance: change('900.00', '858.33', '-41.67'),
          savings: change('140.00', '181.67', '41.67'),
          debt: change('0.00', '0.00', '0.00'),
        },
        {
          month: '2026-03',
          balance: change('900.00', '803.33', '-96.67'),
          savings: change('140.00', '236.67', '96.67'),
          debt: change('0.00', '0.00', '0.00'),
        },
        {
          month: '2026-04',
          balance: change('900.00', '755.00', '-145.00'),
          savings: change('140.00', '285.00', '145.00'),
          debt: change('0.00', '0.00', '0.00'),
        },
      ]);
      expect(data).toMatchObject({
        finalBalance: { with: '755.00' },
        finalSavings: { with: '285.00' },
        payoffDate: { without: null, with: null },
        accounts: [
          {
            id: account.id,
            finalBalance: change('100.00', '245.00', '145.00'),
            interest: change('0.00', '0.00', '0.00'),
          },
        ],
        debts: [],
      });
    });

    it('ends a debt before, and keeps what it no longer pays', async () => {
      const credit = await app.get(BankCreditsService).create(ana.id, {
        bankId: 'banco-agricola',
        amount: '1200',
        interestRate: '12',
        term: 12,
        date: '2026-02-01',
        firstPaymentDate: '2026-02-10',
      });
      const hidden = await borrow({ affectsBalance: false });
      await record(Income, '5000', '2026-02-02');
      const query = `extraPayments=${credit.id}:100&oneTimePayments=${hidden.id.toUpperCase()}:80&months=12`;
      const data = await whatIf(query);
      const [loan, bank] = [hidden.id, credit.id].map((id) =>
        data?.debts.find((debt) => debt.id === id),
      );

      expect(bank).toMatchObject({
        type: 'bank_credit',
        name: 'Banco Agrícola',
        payoffDate: { without: '2027-01-10', with: '2026-07-10' },
      });
      const saved = Number(bank?.interest.difference);
      expect(saved).toBeLessThan(0);
      expect(bank?.total.difference).toBe(bank?.interest.difference);
      // 20.00 a month on 200.00: 100.00 in March, and 20.00 for 5 months.
      expect(loan).toMatchObject({
        interest: change('0.00', '0.00', '0.00'),
        payoffDate: { without: '2026-12-15', with: '2026-08-15' },
      });
      expect(data?.debtInterest).toEqual(bank?.interest);
      expect(data?.payoffDate).toEqual({
        without: '2027-01-10',
        with: '2026-08-15',
      });
      // The first extra payment, and at the end only the saved interest. The
      // loan isn't in the balance.
      expect(data?.months[0]).toMatchObject({
        balance: { difference: '-100.00' },
        debt: { difference: '-100.00' },
      });
      expect(Number(data?.finalBalance.difference)).toBe(-saved);

      // Without the changes, it's what the other projections say.
      const balance = await project(12);
      const debts = (await get('debts'))
        .body as SuccessEnvelope<DebtsProjectionDto>;
      expect(data?.months.map((month) => month.balance.without)).toEqual(
        balance.months.map((month) => month.balance),
      );
      expect(data?.months.map(({ debt }) => debt.without)).toEqual(
        debts.data?.months.map(({ remaining }) => remaining),
      );
    });

    it('can end a debt that otherwise never does', async () => {
      const loan = await borrow({
        interestRate: '10',
        interestPeriod: InterestPeriod.Monthly,
      });
      const other = await borrow({
        interestRate: '10',
        interestPeriod: InterestPeriod.Monthly,
      });
      const data = await whatIf(`extraPayments=${loan.id}:100`);
      expect(data).toMatchObject({
        debtInterest: { without: null, with: null, difference: null },
        debts: [
          {
            interest: { without: null, difference: null },
            payoffDate: { without: null, with: '2026-04-15' },
          },
        ],
      });
      expect(data?.debts[0]?.total.with).not.toBeNull();
      expect(data?.debts).not.toContainEqual(
        expect.objectContaining({ id: other.id }),
      );
    });

    it('pays more to a card than the user does now', async () => {
      const card = await addCard('200');
      const data = await whatIf(
        `cardPayments=${card.id}:50&extraPayments=${card.id}:50&oneTimePayments=${card.id}:20`,
      );
      expect(data?.debts).toMatchObject([
        {
          type: 'credit_card',
          payoffDate: { without: '2026-06-25', with: '2026-03-25' },
        },
      ]);
      expect(Number(data?.debts[0]?.interest.difference)).toBeLessThan(0);
      // Its debt from before was already in the balance, paid in full.
      expect(data?.finalBalance.difference).toBe('0.00');
    });

    it('rejects what can not change', async () => {
      const service = app.get(WhatIfService);
      const errorOf = (query: Partial<WhatIfQueryDto>): Promise<unknown> =>
        service
          .compare(ana.id, Object.assign(new WhatIfQueryDto(), query))
          .catch((error: unknown) => error);
      const card = await addCard('200');
      const { pawn } = await app.get(PawnsService).create(ana.id, {
        item: 'Laptop',
        amount: '100',
        interestRate: '10',
        date: '2026-02-01',
        dueDate: '2026-03-20',
      });
      for (const { id } of [card, pawn]) {
        expect(await errorOf({ extraPayments: [`${id}:10`] })).toMatchObject({
          status: 400,
          options: { errorCode: 'EXTRA_PAYMENT_NOT_ALLOWED' },
        });
      }

      const account = await addSavings('100');
      const loan = await borrow();
      const [, luisToken] = await signUp('luis');
      const status = async (query: string, token = luisToken) =>
        (await get(`what-if?${query}`, token)).status;
      expect(await status(`extraSavings=${account.id}:50`)).toBe(404);
      expect(await status(`oneTimePayments=${loan.id}:50`)).toBe(404);
      expect(await status(`oneTimePayments=${loan.id}:0`, anaToken)).toBe(400);
      expect(await status('extraSavings=x:5', anaToken)).toBe(400);
    });
  });
});
