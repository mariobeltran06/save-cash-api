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
import { InterestPeriod } from '../src/loans/loan-enums.js';
import { SavingsAccountResponseDto } from '../src/savings/dto/savings-account-response.dto.js';
import { SavingsMovementResponseDto } from '../src/savings/dto/savings-movement-response.dto.js';
import {
  SavingsAccountStatus,
  SavingsMovementType,
} from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';

const PATH = '/api/v1/savings-accounts';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const ACCOUNT = {
  bankId: 'banco-agricola',
  name: 'Emergencias',
  initialBalance: '500',
  interestRate: '3',
  interestPeriod: InterestPeriod.Yearly,
  goalAmount: '1000',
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

  const send = (
    method: Method,
    path = '',
    body?: object,
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](PATH + path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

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
    const summary = await app.get(TransactionsService).summarize(ana.id, month);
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
      goalAmount: '1000.00',
      goalRemaining: '500.00',
      date: '2026-01-05',
      status: 'active',
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${account.id}`;
    const monthly = { interestPeriod: 'monthly', goalAmount: '400' };
    expect(dataOf(await send('patch', path, monthly))).toMatchObject({
      estimatedMonthlyInterest: '15.00',
      goalRemaining: '0.00',
    });
    const none = { interestRate: null, goalAmount: null };
    expect(dataOf(await send('patch', path, none))).toMatchObject({
      ...none,
      interestPeriod: null,
      estimatedMonthlyInterest: null,
      goalRemaining: null,
    });
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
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
    const summary = await app
      .get(TransactionsService)
      .summarize(ana.id, '2026-02');
    expect(summary).toMatchObject({ income: '0.00', expense: '0.00' });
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
