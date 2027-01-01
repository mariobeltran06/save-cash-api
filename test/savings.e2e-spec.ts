import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import {
  InterestPeriod,
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { BankCreditsService } from '../src/bank-credits/bank-credits.service.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import { CardPaymentType } from '../src/credit-cards/card-enums.js';
import { LoansService } from '../src/loans/loans.service.js';
import { PawnsService } from '../src/pawns/pawns.service.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { SavingsAccountResponseDto } from '../src/savings/dto/savings-account-response.dto.js';
import { SavingsMovementResponseDto } from '../src/savings/dto/savings-movement-response.dto.js';
import {
  SavingsAccountStatus,
  SavingsMovementType,
} from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/savings-accounts';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const ACCOUNT = {
  bankId: 'banco-agricola',
  name: 'Emergencias',
  initialBalance: '500',
  interestRate: '3',
  interestPeriod: InterestPeriod.Yearly,
  date: '2026-01-05',
};
const { Deposit, Withdrawal, Interest } = SavingsMovementType;

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = SavingsAccountResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Savings (e2e)', () => {
  let app: INestApplication<App>;
  let service: SavingsService;
  let ana: User;
  let anaToken: string;
  let luisToken: string;

  const call = (
    method: Method,
    path: string,
    body?: object,
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const send = (method: Method, path = '', body?: object, token = anaToken) =>
    call(method, `/savings-accounts${path}`, body, token);

  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    const { accessToken } = await app.get(TokenService).issue(user.id);
    return [user, accessToken];
  };

  const add = async (change: object = {}): Promise<string> =>
    (await service.create(ana.id, { ...ACCOUNT, ...change })).id;
  const move = async (
    id: string,
    type: SavingsMovementType,
    amount: string,
    date: string,
  ): Promise<string> => {
    // The clock is stopped, and the ids of one millisecond have no order.
    vi.advanceTimersByTime(1);
    return (await service.addMovement(ana.id, id, { type, amount, date })).id;
  };
  /** previousBalance, savingsDeposits, savingsWithdrawals and balance. */
  const totals = async (month: string) => {
    const summary = await monthTotals(app, ana.id, month);
    const { previousBalance, savingsDeposits, savingsWithdrawals } = summary;
    return [
      previousBalance,
      savingsDeposits,
      savingsWithdrawals,
      summary.balance,
    ];
  };
  const makeOld = (table: string) =>
    app
      .get(DataSource)
      .query(
        `UPDATE "${table}" SET "created_at" = now() - INTERVAL '3 months'`,
      );

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-02-15T12:00:00Z');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    service = app.get(SavingsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('records, reads, corrects and deletes an account', async () => {
    const created = await send('post', '', ACCOUNT);
    expect(created.status).toBe(201);
    const account = dataOf(created);
    // The exact body: no owner.
    expect(account).toEqual({
      id: expect.any(String) as string,
      bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
      name: 'Emergencias',
      lastFourDigits: null,
      balance: '500.00',
      interestEarned: '0.00',
      initialBalance: '500.00',
      interestRate: '3.00',
      interestPeriod: 'yearly',
      estimatedMonthlyInterest: '1.25',
      date: '2026-01-05',
      status: 'active',
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${account.id}`;
    const monthly = { interestPeriod: 'monthly' };
    expect(dataOf(await send('patch', path, monthly))).toMatchObject({
      estimatedMonthlyInterest: '15.00',
    });
    const none = { interestRate: null };
    expect(dataOf(await send('patch', path, none))).toMatchObject({
      ...none,
      interestPeriod: null,
      estimatedMonthlyInterest: null,
    });
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
  });

  it('changes nothing with an empty change', async () => {
    const path = `/${await add()}`;
    const before = dataOf(await send('get', path));
    expect(dataOf(await send('patch', path, {}))).toEqual(before);
  });

  it('sums what moves until today, and lists it by type', async () => {
    const id = await add();
    const deposit = await send('post', `/${id}/movements`, {
      type: 'deposit',
      amount: '100',
      date: '2026-01-31',
    });
    expect(deposit.status).toBe(201);
    expect(dataOf<SavingsMovementResponseDto>(deposit)).toEqual({
      id: expect.any(String) as string,
      type: 'deposit',
      amount: '100.00',
      date: '2026-01-31',
      description: null,
      paidFor: null,
      investment: null,
      attachment: null,
      createdAt: expect.any(String) as string,
    });
    await move(id, Interest, '3.50', '2026-01-31');
    const withdrawal = await move(id, Withdrawal, '20', '2026-02-10');
    await move(id, Deposit, '999', '2026-02-16');

    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      balance: '583.50',
      interestEarned: '3.50',
    });
    const types = async (query = '') =>
      dataOf<SavingsMovementResponseDto[]>(
        await send('get', `/${id}/movements${query}`),
      ).map(({ type }) => type);
    expect(await types()).toEqual([Deposit, Withdrawal, Interest, Deposit]);
    expect(await types('?type=interest')).toEqual([Interest]);

    const path = `/${id}/movements/${withdrawal}`;
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('delete', path)).status).toBe(404);
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('603.50');
  });

  it('adds up each bank, without the closed accounts', async () => {
    expect(dataOf(await send('get', '/summary'))).toEqual({
      total: '0.00',
      banks: [],
    });
    const first = await add();
    await add({ initialBalance: '50' });
    await add({ bankId: 'banco-cuscatlan', initialBalance: '600' });
    const closed = await add({
      bankId: 'banco-cuscatlan',
      initialBalance: '0',
    });
    await service.update(ana.id, closed, {
      status: SavingsAccountStatus.Closed,
    });
    await move(first, Deposit, '100', '2026-02-01');
    await move(first, Deposit, '999', '2026-02-16');

    expect(dataOf(await send('get', '/summary'))).toMatchObject({
      total: '1250.00',
      banks: [
        { bank: { id: 'banco-agricola' }, balance: '650.00' },
        { bank: { id: 'banco-cuscatlan' }, balance: '600.00' },
      ],
    });

    const top = await send('get', '/summary?limit=1');
    const { meta } = top.body as SuccessEnvelope<unknown>;
    expect(top.body).toMatchObject({
      data: { total: '1250.00', banks: [{ bank: { id: 'banco-agricola' } }] },
      meta: { limit: 1, hasMore: true },
    });
    const rest = await send('get', `/summary?cursor=${meta?.nextCursor ?? ''}`);
    expect(rest.body).toMatchObject({
      data: { total: '1250.00', banks: [{ bank: { id: 'banco-cuscatlan' } }] },
      meta: { nextCursor: null, hasMore: false },
    });
    const list = async (query: string) =>
      dataOf<object[]>(await send('get', query)).length;
    expect(await list('?bankId=banco-cuscatlan')).toBe(2);
    expect(await list('?bankId=banco-cuscatlan&status=closed')).toBe(1);
  });

  it('moves the balance of the month, but not as an expense or income', async () => {
    const [first, second] = [await add(), await add({ initialBalance: '0' })];
    await move(first, Deposit, '100', '2026-01-10');
    await move(first, Interest, '5', '2026-01-31');
    expect(await totals('2026-01')).toEqual([
      '0.00',
      '100.00',
      '0.00',
      '-100.00',
    ]);

    // From one account to another one: nothing changes.
    await move(first, Withdrawal, '30', '2026-02-01');
    await move(second, Deposit, '30', '2026-02-01');
    await move(first, Withdrawal, '40', '2026-02-02');
    expect(await totals('2026-02')).toEqual([
      '-100.00',
      '30.00',
      '70.00',
      '-60.00',
    ]);
    expect(await totals('2026-03')).toEqual([
      '-60.00',
      '0.00',
      '0.00',
      '-60.00',
    ]);
    const summary = await monthTotals(app, ana.id, '2026-02');
    expect(summary).toMatchObject({ income: '0.00', expense: '0.00' });
  });

  it('pays an expense, which changes its withdrawal', async () => {
    const [id, other] = [await add(), await add({ name: 'Otra' })];
    await move(id, Deposit, '100', '2026-02-01');
    const before = await totals('2026-02');
    const balances = async () => {
      const { items } = await service.list(ana.id, { limit: 20 });
      const sums = await service.sumsOf(items, '2026-02-15');
      return [sums.get(id)?.balance, sums.get(other)?.balance];
    };
    const created = await call('post', '/transactions', {
      type: 'expense',
      amount: '40',
      date: '2026-02-10',
      savingsAccountId: id,
    });
    const expense = dataOf<TransactionResponseDto>(created);
    expect(expense.savingsAccount).toEqual({ id, name: 'Emergencias' });
    expect(await balances()).toEqual(['560.00', '500.00']);
    // What was available was already without it.
    const after = await totals('2026-02');
    expect([after[2], after[3]]).toEqual(['40.00', before[3]]);

    const page = await service.listMovements(ana.id, id, {
      limit: 20,
      type: Withdrawal,
    });
    const withdrawal = page.items[0]?.id ?? '';
    const direct = await send('delete', `/${id}/movements/${withdrawal}`);
    expect(direct).toMatchObject({
      status: 409,
      body: { error: { code: 'PAYMENT_WITHDRAWAL' } },
    });

    const path = `/transactions/${expense.id}`;
    await call('patch', path, { amount: '50' });
    expect(await balances()).toEqual(['550.00', '500.00']);
    await call('patch', path, { savingsAccountId: other });
    expect(await balances()).toEqual(['600.00', '450.00']);
    const asIncome = await call('patch', path, { type: 'income' });
    expect(dataOf<TransactionResponseDto>(asIncome).savingsAccount).toBeNull();
    expect(await balances()).toEqual(['600.00', '500.00']);

    const expenses = app.get(TransactionsService);
    await expenses.update(ana.id, expense.id, {
      type: TransactionType.Expense,
      savingsAccountId: id,
    });
    expect(await balances()).toEqual(['550.00', '500.00']);
    await expenses.delete(ana.id, expense.id);
    expect(await balances()).toEqual(['600.00', '500.00']);
  });

  /** One of each debt, of $300.00, and how to pay it from an account. */
  const debts = async (affectsBalance: boolean) => {
    const loans = app.get(LoansService);
    const credits = app.get(BankCreditsService);
    const pawns = app.get(PawnsService);
    const common = { amount: '300', date: '2026-01-10', affectsBalance };
    const loan = await loans.create(ana.id, {
      ...common,
      direction: LoanDirection.Borrowed,
      person: { firstName: 'Rosa', lastName: 'Paz' },
      installmentAmount: '50',
      frequency: LoanFrequency.Monthly,
      firstPaymentDate: '2026-02-10',
    });
    const credit = await credits.create(ana.id, {
      ...common,
      bankId: 'banco-agricola',
      interestRate: '0',
      term: 12,
      firstPaymentDate: '2026-02-10',
    });
    const { pawn } = await pawns.create(ana.id, {
      ...common,
      item: 'Laptop',
      dueDate: '2026-04-10',
    });
    return {
      loan: `/loans/${loan.id}/movements`,
      bank_credit: `/bank-credits/${credit.id}/payments`,
      pawn: `/pawns/${pawn.id}/payments`,
    };
  };

  it.each([
    [true, '90.00'],
    // Neither the payments nor the withdrawals count.
    [false, '0.00'],
  ])('pays debts with affectsBalance: %s', async (affects, withdrawn) => {
    const id = await add();
    const paths = await debts(affects);
    const before = await totals('2026-02');
    const payments: string[] = [];
    for (const path of Object.values(paths)) {
      const paid = await call('post', path, {
        ...(path.startsWith('/loans') && { type: LoanMovementType.Payment }),
        amount: '30',
        date: '2026-02-10',
        savingsAccountId: id,
      });
      expect(paid.status).toBe(201);
      const payment = dataOf<TransactionResponseDto>(paid);
      expect(payment.savingsAccount).toEqual({ id, name: 'Emergencias' });
      expect(dataOf<object[]>(await call('get', path))).toEqual([payment]);
      payments.push(`${path}/${payment.id}`);
    }
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('410.00');
    const after = await totals('2026-02');
    expect([after[2], after[3]]).toEqual([withdrawn, before[3]]);
    const list = await send('get', `/${id}/movements`);
    expect(
      dataOf<SavingsMovementResponseDto[]>(list)
        .map(({ paidFor }) => paidFor)
        .sort(),
    ).toEqual(Object.keys(paths).sort());

    for (const path of payments) {
      expect((await call('delete', path)).status).toBe(200);
    }
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('500.00');
  });

  it('pays off a loan, a credit and a pawn', async () => {
    const id = await add({ initialBalance: '1000' });
    const paths = await debts(true);
    const body = { date: '2026-02-10', savingsAccountId: id };
    for (const path of [
      paths.loan.replace('movements', 'payoff'),
      paths.bank_credit.replace('payments', 'payoff'),
      paths.pawn.replace('payments', 'redeem'),
    ]) {
      expect((await call('post', path, body)).status).toBeLessThan(300);
    }
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('100.00');
    // Undoing it gives the money back.
    const reopen = paths.pawn.replace('payments', 'reopen');
    expect((await call('post', reopen, {})).status).toBe(200);
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('400.00');
  });

  it('pays a credit card, and what was bought counts only once', async () => {
    const id = await add();
    const cards = app.get(CreditCardsService);
    const card = await cards.create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Visa',
      creditLimit: '500',
      interestRate: '36',
      closingDay: 5,
      paymentDay: 25,
      initialBalance: '20',
      date: '2026-01-05',
    });
    await app.get(TransactionsService).create(ana.id, {
      type: TransactionType.Expense,
      amount: '80',
      date: '2026-02-02',
      creditCardId: card.id,
    });
    const path = `/credit-cards/${card.id}/payments`;
    const body = { date: '2026-02-10', savingsAccountId: id };
    const paid = await call('post', path, { ...body, type: 'total' });
    expect(dataOf<TransactionResponseDto>(paid)).toMatchObject({
      amount: '100.00',
      savingsAccount: { id },
    });
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('400.00');
    expect(await totals('2026-02')).toEqual(['0.00', '0.00', '100.00', '0.00']);
    const cashback = await call('post', path, {
      ...body,
      type: CardPaymentType.Other,
      amount: '1',
      paymentMethod: 'cashback',
    });
    expect(cashback.body).toMatchObject({
      error: { code: 'INVALID_SAVINGS_PAYMENT' },
    });
  });

  it('gives the money back even to a closed account', async () => {
    const id = await add({ initialBalance: '40' });
    const expenses = app.get(TransactionsService);
    const { id: expense } = await expenses.create(ana.id, {
      type: TransactionType.Expense,
      amount: '40',
      date: '2026-02-10',
      savingsAccountId: id,
    });
    await service.update(ana.id, id, { status: SavingsAccountStatus.Closed });
    await expenses.delete(ana.id, expense);
    expect(dataOf(await send('get', '/summary'))).toMatchObject({
      total: '40.00',
    });
  });

  it('rejects what savings cannot pay, and saves nothing', async () => {
    const id = await add();
    const closed = await add({ initialBalance: '0' });
    await service.update(ana.id, closed, {
      status: SavingsAccountStatus.Closed,
    });
    const expense = {
      type: 'expense',
      amount: '40',
      date: '2026-02-10',
      savingsAccountId: id,
    };
    const answers: [string, Response][] = [
      [
        'INSUFFICIENT_SAVINGS',
        await call('post', '/transactions', { ...expense, amount: '501' }),
      ],
      [
        'INVALID_SAVINGS_PAYMENT',
        await call('post', '/transactions', { ...expense, type: 'income' }),
      ],
      [
        'SAVINGS_ACCOUNT_NOT_FOUND',
        await call('post', '/transactions', {
          ...expense,
          savingsAccountId: closed,
        }),
      ],
      [
        'SAVINGS_ACCOUNT_NOT_FOUND',
        await call('post', '/transactions', expense, luisToken),
      ],
    ];
    const docs = (await request(app.getHttpServer()).get('/docs-json'))
      .body as OpenAPIObject;
    const documented = JSON.stringify(
      docs.paths['/api/v1/transactions']?.post?.responses,
    );
    for (const [code, { status, body }] of answers) {
      expect([status, body]).toMatchObject([400, { error: { code } }]);
      expect(documented).toContain(JSON.stringify(body));
    }
    const { items } = await app
      .get(TransactionsService)
      .list(ana.id, { limit: 20 });
    expect(items).toEqual([]);

    const { loan } = await debts(true);
    const payment = { type: 'payment', amount: '5', date: '2026-02-10' };
    await call('post', loan, { ...payment, savingsAccountId: id });
    const more = { ...payment, type: 'addition', savingsAccountId: id };
    for (const answer of [
      await call('post', loan, more),
      await call('patch', loan.replace('/movements', ''), {
        direction: 'lent',
      }),
    ]) {
      expect(answer.body).toMatchObject({
        error: { code: 'INVALID_SAVINGS_PAYMENT' },
      });
    }
  });

  it('lets only one of two withdrawals take the same money', async () => {
    const id = await add({ initialBalance: '100' });
    const body = { type: Withdrawal, amount: '80', date: '2026-02-01' };
    const results = await Promise.allSettled([
      service.addMovement(ana.id, id, body),
      service.addMovement(ana.id, id, body),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  it('locks what was recorded 3 months ago', async () => {
    const id = await add();
    const old = await move(id, Deposit, '10', '2026-02-01');
    await makeOld('savings_movements');
    await makeOld('savings_accounts');
    for (const answer of [
      await send('patch', `/${id}`, { initialBalance: '1' }),
      await send('patch', `/${id}`, { date: '2026-01-01' }),
      await send('delete', `/${id}`),
      await send('delete', `/${id}/movements/${old}`),
    ]) {
      expect(answer).toMatchObject({
        status: 409,
        body: { error: { code: 'RECORD_LOCKED' } },
      });
    }
    // The account is still in use.
    const recent = await move(id, Deposit, '10', '2026-02-02');
    await service.deleteMovement(ana.id, id, recent);
    expect(dataOf(await send('patch', `/${id}`, { name: 'Casa' })).name).toBe(
      'Casa',
    );
  });

  it('rejects what makes no sense, with the documented errors', async () => {
    const id = await add({ initialBalance: '0', interestRate: null });
    const deposit = await move(id, Deposit, '50', '2026-02-01');
    await move(id, Withdrawal, '50', '2026-02-10');
    const closed = await add({ initialBalance: '0' });
    await service.update(ana.id, closed, {
      status: SavingsAccountStatus.Closed,
    });
    const full = await add();
    const record = (account: string, type: string, date: string) =>
      send('post', `/${account}/movements`, { type, amount: '1', date });

    const answers: [string, Method, string, Response][] = [
      [
        '',
        'post',
        'BANK_NOT_FOUND',
        await send('post', '', { ...ACCOUNT, bankId: 'x' }),
      ],
      [
        '',
        'post',
        'INTEREST_PERIOD_REQUIRED',
        await send('post', '', { ...ACCOUNT, interestPeriod: null }),
      ],
      [
        '/{id}',
        'patch',
        'MOVEMENT_BEFORE_ACCOUNT',
        await send('patch', `/${id}`, { date: '2026-02-02' }),
      ],
      [
        '/{id}',
        'patch',
        'CLOSED_ACCOUNT_WITH_MONEY',
        await send('patch', `/${full}`, { status: 'closed' }),
      ],
      [
        '/{id}/movements',
        'post',
        'MOVEMENT_BEFORE_ACCOUNT',
        await record(id, 'deposit', '2026-01-04'),
      ],
      // There was money in between, but not on that day.
      [
        '/{id}/movements',
        'post',
        'INSUFFICIENT_SAVINGS',
        await record(id, 'withdrawal', '2026-01-31'),
      ],
      [
        '/{id}/movements',
        'post',
        'CLOSED_ACCOUNT_WITH_MONEY',
        await record(closed, 'deposit', '2026-02-01'),
      ],
      [
        '/{id}/movements/{movementId}',
        'delete',
        'INSUFFICIENT_SAVINGS',
        await send('delete', `/${id}/movements/${deposit}`),
      ],
    ];
    const docs = (await request(app.getHttpServer()).get('/docs-json'))
      .body as OpenAPIObject;
    for (const [path, method, code, { status, body }] of answers) {
      expect(body).toMatchObject({ error: { code } });
      const responses = docs.paths[PATH + path]?.[method]?.responses;
      expect(JSON.stringify(responses?.[status])).toContain(
        JSON.stringify(body),
      );
    }
    // Nothing changed.
    const page = await service.listMovements(ana.id, id, { limit: 20 });
    expect(page.items).toHaveLength(2);
  });

  it("hides and protects someone else's", async () => {
    const id = await add();
    const movement = await move(id, Deposit, '20', '2026-02-01');
    for (const account of [id, UNKNOWN, 'x']) {
      const token = account === id ? luisToken : anaToken;
      const body = { type: 'deposit', amount: '1', date: '2026-02-01' };
      const path = `/${account}`;
      const answers = [
        await send('get', path, undefined, token),
        await send('patch', path, { name: 'x' }, token),
        await send('delete', path, undefined, token),
        await send('get', `${path}/movements`, undefined, token),
        await send('post', `${path}/movements`, body, token),
        await send('delete', `${path}/movements/${movement}`, undefined, token),
      ];
      expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(404));
    }
    const list = await send('get', '', undefined, luisToken);
    expect(dataOf<object[]>(list)).toEqual([]);
    const summary = await send('get', '/summary', undefined, luisToken);
    expect(dataOf(summary)).toEqual({ total: '0.00', banks: [] });
  });
});
