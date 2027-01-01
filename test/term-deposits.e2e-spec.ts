import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import {
  ErrorEnvelope,
  SuccessEnvelope,
} from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { SavingsMovementType } from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import {
  DepositTermUnit,
  TermDepositStatus,
} from '../src/term-deposits/deposit-enums.js';
import { CreateTermDepositDto } from '../src/term-deposits/dto/create-term-deposit.dto.js';
import { TermDepositResponseDto } from '../src/term-deposits/dto/term-deposit-response.dto.js';
import { TermDepositsService } from '../src/term-deposits/term-deposits.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const DEPOSIT = {
  bankId: 'banco-agricola',
  amount: '1000',
  interestRate: '5',
  term: 180,
  date: '2026-01-10',
};

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = TermDepositResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};
const errorOf = ({ status, body }: Response) => [
  status,
  (body as ErrorEnvelope).error.code,
];

describe('Term deposits (e2e)', () => {
  let app: INestApplication<App>;
  let deposits: TermDepositsService;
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
      [method](`/api/v1/term-deposits${path}`)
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
  const add = async (
    change: Partial<CreateTermDepositDto> = {},
  ): Promise<string> =>
    (await deposits.create(ana.id, { ...DEPOSIT, ...change })).id;
  const age = (id: string, column: 'created_at' | 'withdrawn_at') =>
    app
      .get(DataSource)
      .query(
        `UPDATE "term_deposits" SET "${column}" = now() - INTERVAL '3 months 1 day' WHERE "id" = $1`,
        [id],
      );
  /** What the month saves, gets back and has left. */
  const monthOf = async (month: string) => {
    const { savingsDeposits, savingsWithdrawals, balance } = await monthTotals(
      app,
      ana.id,
      month,
    );
    return [savingsDeposits, savingsWithdrawals, balance];
  };

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-07-10T12:00:00Z');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    deposits = app.get(TermDepositsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('records a deposit with its due date and what it earns', async () => {
    const created = await send('post', '', { ...DEPOSIT, date: '2026-07-01' });
    expect(created.status).toBe(201);
    expect(dataOf(created)).toMatchObject({
      bank: { id: 'banco-agricola' },
      amount: '1000.00',
      interestRate: '5.00',
      interestPayment: 'at_maturity',
      termUnit: 'days',
      dueDate: '2026-12-28',
      daysLeft: 171,
      status: 'active',
      estimatedInterest: '24.66',
      maturityAmount: '1024.66',
      withdrawnDate: null,
      isPreexisting: false,
    });
    const { id } = dataOf(created);
    expect(dataOf(await send('get', `/${id}`))).toEqual(dataOf(created));
  });

  it('rejects an unknown bank and a term that is too long', async () => {
    const reject = async (change: object) =>
      errorOf(await send('post', '', { ...DEPOSIT, ...change }));
    expect(await reject({ bankId: 'x' })).toEqual([400, 'BANK_NOT_FOUND']);
    expect(await reject({ termUnit: 'months' })).toEqual([400, 'INVALID_TERM']);
    expect(await reject({ amount: '0' })).toEqual([400, 'VALIDATION_ERROR']);
  });

  it('filters by status and bank, and adds up what is in the banks', async () => {
    const withdrawn = await add();
    await deposits.withdraw(ana.id, withdrawn, { date: '2026-07-09' });
    const matured = await add();
    const active = await add({ bankId: 'banco-cuscatlan', term: 365 });
    await add({ date: '2026-07-11' });

    const ids = async (status: TermDepositStatus) =>
      dataOf<TermDepositResponseDto[]>(
        await send('get', `?status=${status}&limit=1`),
      ).map(({ id }) => id);
    expect(await ids(TermDepositStatus.Matured)).toEqual([matured]);
    expect(await ids(TermDepositStatus.Withdrawn)).toEqual([withdrawn]);
    const inBank = await send('get', '?bankId=banco-cuscatlan&status=active');
    expect(
      dataOf<TermDepositResponseDto[]>(inBank).map(({ id }) => id),
    ).toEqual([active]);

    // Neither the withdrawn one nor the one of tomorrow.
    expect(dataOf<object>(await send('get', '/summary'))).toMatchObject({
      total: '2000.00',
      estimatedInterest: '74.66',
      banks: [
        { bank: { id: 'banco-agricola' }, amount: '1000.00' },
        { bank: { id: 'banco-cuscatlan' }, amount: '1000.00' },
      ],
    });

    const top = await send('get', '/summary?limit=1');
    const { meta } = top.body as SuccessEnvelope<unknown>;
    expect(top.body).toMatchObject({
      data: { total: '2000.00', banks: [{ bank: { id: 'banco-agricola' } }] },
      meta: { limit: 1, hasMore: true },
    });
    const rest = await send('get', `/summary?cursor=${meta?.nextCursor ?? ''}`);
    expect(rest.body).toMatchObject({
      data: { total: '2000.00', banks: [{ bank: { id: 'banco-cuscatlan' } }] },
      meta: { nextCursor: null, hasMore: false },
    });
  });

  it('works out the due date again after a change', async () => {
    const id = await add();
    const change = { term: 6, termUnit: DepositTermUnit.Months };
    expect(dataOf(await send('patch', `/${id}`, change))).toMatchObject({
      dueDate: '2026-07-10',
      amount: '1000.00',
    });
    expect(
      dataOf(await send('patch', `/${id}`, { date: '2026-01-31' })).dueDate,
    ).toBe('2026-07-31');
    expect(errorOf(await send('patch', `/${id}`, { term: 200 }))).toEqual([
      400,
      'INVALID_TERM',
    ]);
  });

  it('counts in the balance of the month when it opens and when it ends', async () => {
    const id = await add();
    expect(await monthOf('2026-01')).toEqual(['1000.00', '0.00', '-1000.00']);

    const withdrawn = await send('post', `/${id}/withdraw`, {
      date: '2026-07-09',
    });
    expect(withdrawn.status).toBe(200);
    expect(dataOf(withdrawn)).toMatchObject({
      status: 'withdrawn',
      daysLeft: null,
      withdrawnDate: '2026-07-09',
      withdrawnAmount: '1024.66',
    });
    expect(await monthOf('2026-06')).toEqual(['0.00', '0.00', '-1000.00']);
    expect(await monthOf('2026-07')).toEqual(['0.00', '1024.66', '24.66']);

    await send('post', `/${id}/reopen`);
    expect(await monthOf('2026-07')).toEqual(['0.00', '0.00', '-1000.00']);
    await send('delete', `/${id}`);
    expect(await monthOf('2026-07')).toEqual(['0.00', '0.00', '0.00']);
  });

  it('opens one that the user already had with no change in the balance', async () => {
    const id = await add({ isPreexisting: true });
    expect(await monthOf('2026-01')).toEqual(['0.00', '0.00', '0.00']);
    await deposits.withdraw(ana.id, id, { date: '2026-07-09', amount: '1020' });
    expect(await monthOf('2026-07')).toEqual(['0.00', '1020.00', '1020.00']);
  });

  it('needs the amount before the due date, and a day that makes sense', async () => {
    const id = await add({ term: 365 });
    const withdraw = (body: object) => send('post', `/${id}/withdraw`, body);
    expect(errorOf(await withdraw({ date: '2026-07-09' }))).toEqual([
      400,
      'WITHDRAWN_AMOUNT_REQUIRED',
    ]);
    for (const date of ['2026-01-09', '2026-07-11']) {
      expect(errorOf(await withdraw({ date, amount: '990' }))).toEqual([
        400,
        'INVALID_WITHDRAWAL_DATE',
      ]);
    }
    // Less than what was deposited, because of the penalty.
    const early = await withdraw({ date: '2026-07-09', amount: '990' });
    expect(dataOf(early).withdrawnAmount).toBe('990.00');
    expect(
      errorOf(await withdraw({ date: '2026-07-09', amount: '990' })),
    ).toEqual([409, 'DEPOSIT_WITHDRAWN']);
    expect(errorOf(await send('patch', `/${id}`, { term: 30 }))).toEqual([
      409,
      'DEPOSIT_WITHDRAWN',
    ]);
  });

  it('opens one from a savings account in a single record', async () => {
    const savings = app.get(SavingsService);
    const { id: savingsAccountId } = await savings.create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Emergencias',
      initialBalance: '1500',
      date: '2026-01-01',
    });
    const left = async () => {
      const account = await savings.get(ana.id, savingsAccountId);
      const sums = await savings.sumsOf([account], '2026-07-10');
      return sums.get(savingsAccountId)?.balance;
    };
    const body = { ...DEPOSIT, savingsAccountId };
    const created = dataOf(await send('post', '', body));
    expect(created.savingsAccount).toEqual({
      id: savingsAccountId,
      name: 'Emergencias',
    });
    expect(await left()).toBe('500.00');
    expect(await monthOf('2026-01')).toEqual(['1000.00', '1000.00', '0.00']);

    // Its withdrawal changes with it, and never alone.
    const path = `/${created.id}`;
    await send('patch', path, { amount: '1200' });
    expect(await left()).toBe('300.00');
    const { items } = await savings.listMovements(ana.id, savingsAccountId, {
      limit: 20,
    });
    expect(items).toMatchObject([
      { amount: '1200.00', termDepositId: created.id },
    ]);
    await expect(
      savings.deleteMovement(ana.id, savingsAccountId, items[0]?.id ?? ''),
    ).rejects.toMatchObject({ status: 409 });

    expect(errorOf(await send('patch', path, { amount: '1501' }))).toEqual([
      400,
      'INSUFFICIENT_SAVINGS',
    ]);
    expect(errorOf(await send('patch', path, { isPreexisting: true }))).toEqual(
      [400, 'INVALID_DEPOSIT_SOURCE'],
    );
    const none = await send('patch', path, { savingsAccountId: null });
    expect(dataOf(none).savingsAccount).toBeNull();
    expect(await left()).toBe('1500.00');

    // Nothing stays if the account can't pay.
    expect(
      errorOf(await send('post', '', { ...body, amount: '1501' })),
    ).toEqual([400, 'INSUFFICIENT_SAVINGS']);
    expect(
      errorOf(await send('post', '', { ...body, savingsAccountId: UNKNOWN })),
    ).toEqual([400, 'SAVINGS_ACCOUNT_NOT_FOUND']);
    expect(dataOf(await send('get'))).toHaveLength(1);

    const again = dataOf(await send('post', '', { ...body, amount: '1500' }));
    expect(await left()).toBe('0.00');
    await send('delete', `/${again.id}`);
    expect(await left()).toBe('1500.00');
  });

  it('withdraws into a savings account in a single record', async () => {
    const savings = app.get(SavingsService);
    const open = async (date: string) =>
      (
        await savings.create(ana.id, {
          bankId: 'banco-agricola',
          name: 'Emergencias',
          initialBalance: '1000',
          date,
        })
      ).id;
    const account = await open('2026-01-01');
    const late = await open('2026-07-10');
    const left = async () => {
      const sums = await savings.sumsOf(
        [await savings.get(ana.id, account)],
        '2026-07-10',
      );
      return sums.get(account)?.balance;
    };
    // From the account, and back to it.
    const id = await add({ savingsAccountId: account });
    expect(await left()).toBe('0.00');
    const date = '2026-07-09';
    const withdraw = (savingsAccountId: string) =>
      send('post', `/${id}/withdraw`, { date, savingsAccountId });
    expect(errorOf(await withdraw(UNKNOWN))).toEqual([
      400,
      'SAVINGS_ACCOUNT_NOT_FOUND',
    ]);
    expect(errorOf(await withdraw(late))).toEqual([
      400,
      'MOVEMENT_BEFORE_ACCOUNT',
    ]);
    expect(dataOf(await withdraw(account))).toMatchObject({
      status: 'withdrawn',
      withdrawnAmount: '1024.66',
      payoutAccount: { id: account, name: 'Emergencias' },
    });
    expect(await left()).toBe('1024.66');
    expect(await monthOf('2026-07')).toEqual(['1024.66', '1024.66', '0.00']);
    const { items } = await savings.listMovements(ana.id, account, {
      limit: 20,
    });
    await expect(
      savings.deleteMovement(ana.id, account, items[0]?.id ?? ''),
    ).rejects.toMatchObject({ status: 409 });

    // Once spent, the money can't leave the account again.
    const spent = await savings.addMovement(ana.id, account, {
      type: SavingsMovementType.Withdrawal,
      amount: '1010',
      date: '2026-07-10',
    });
    const overdrawn = [400, 'INSUFFICIENT_SAVINGS'];
    expect(errorOf(await send('post', `/${id}/reopen`))).toEqual(overdrawn);
    expect(errorOf(await send('delete', `/${id}`))).toEqual(overdrawn);
    expect(dataOf(await send('get', `/${id}`)).status).toBe('withdrawn');
    await savings.deleteMovement(ana.id, account, spent.id);

    const reopened = dataOf(await send('post', `/${id}/reopen`));
    expect(reopened).toMatchObject({ status: 'matured', payoutAccount: null });
    expect(await left()).toBe('0.00');
    await deposits.withdraw(ana.id, id, { date, savingsAccountId: account });
    expect((await send('delete', `/${id}`)).status).toBe(200);
    expect(await left()).toBe('1000.00');
  });

  it('renews one in a single record, and undoes it', async () => {
    const id = await add({ description: 'Casa' });
    await age(id, 'created_at');
    const renewed = await send('post', `/${id}/renew`, {});
    expect(renewed.status).toBe(201);
    expect(dataOf(renewed)).toMatchObject({
      bank: { id: 'banco-agricola' },
      amount: '1024.66',
      interestRate: '5.00',
      term: 180,
      date: '2026-07-09',
      dueDate: '2027-01-05',
      status: 'active',
      description: 'Casa',
      renewedFromId: id,
      renewedToId: null,
    });
    const newId = dataOf(renewed).id;
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      status: 'withdrawn',
      withdrawnAmount: '1024.66',
      renewedToId: newId,
    });
    // All of it stayed, so nothing is available.
    expect(await monthOf('2026-07')).toEqual([
      '1024.66',
      '1024.66',
      '-1000.00',
    ]);

    const renewedError = [409, 'DEPOSIT_RENEWED'];
    expect(errorOf(await send('post', `/${id}/reopen`))).toEqual(renewedError);
    expect(errorOf(await send('delete', `/${id}`))).toEqual(renewedError);
    expect(errorOf(await send('post', `/${id}/renew`, {}))).toEqual([
      409,
      'DEPOSIT_WITHDRAWN',
    ]);

    expect((await send('delete', `/${newId}`)).status).toBe(200);
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      status: 'matured',
      renewedToId: null,
    });
    expect(await monthOf('2026-07')).toEqual(['0.00', '0.00', '-1000.00']);
  });

  it('renews with other terms, and only the difference counts', async () => {
    const id = await add({ term: 365 });
    const renew = (body: object) => send('post', `/${id}/renew`, body);
    // It isn't due yet.
    expect(errorOf(await renew({}))).toEqual([400, 'INVALID_WITHDRAWAL_DATE']);
    const date = '2026-07-01';
    expect(errorOf(await renew({ date }))).toEqual([
      400,
      'WITHDRAWN_AMOUNT_REQUIRED',
    ]);
    const receivedAmount = '1010';
    expect(
      errorOf(await renew({ date, receivedAmount, termUnit: 'years' })),
    ).toEqual([400, 'INVALID_TERM']);
    const renewed = await renew({
      date,
      receivedAmount,
      amount: '900',
      interestRate: '6',
      interestPayment: 'monthly',
      term: 1,
      termUnit: 'years',
    });
    expect(dataOf(renewed)).toMatchObject({
      amount: '900.00',
      interestRate: '6.00',
      interestPayment: 'monthly',
      dueDate: '2027-07-01',
    });
    expect(await monthOf('2026-07')).toEqual(['900.00', '1010.00', '-890.00']);
  });

  it('changes only what is sent', async () => {
    const id = await add({ term: 30, description: 'Casa' });
    const before = dataOf(await send('get', `/${id}`));
    expect(dataOf(await send('patch', `/${id}`, {}))).toEqual(before);
    const renewed = await send('post', `/${id}/renew`, { description: null });
    expect(dataOf(renewed).description).toBeNull();
  });

  it('does not renew more money than fits', async () => {
    const id = await add({ amount: '9999999999.99', interestRate: '100' });
    expect(errorOf(await send('post', `/${id}/renew`, {}))).toEqual([
      400,
      'RENEWAL_TOO_LARGE',
    ]);
    // It's still in the bank, to renew it for less.
    expect(dataOf(await send('get', `/${id}`)).status).toBe('matured');
  });

  it('after 3 months only lets it be withdrawn', async () => {
    const id = await add();
    expect(errorOf(await send('post', `/${id}/reopen`))).toEqual([
      409,
      'DEPOSIT_NOT_WITHDRAWN',
    ]);
    await age(id, 'created_at');
    const locked = [409, 'RECORD_LOCKED'];
    expect(errorOf(await send('patch', `/${id}`, { term: 30 }))).toEqual(
      locked,
    );
    expect(errorOf(await send('delete', `/${id}`))).toEqual(locked);

    const date = '2026-07-09';
    expect((await send('post', `/${id}/withdraw`, { date })).status).toBe(200);
    expect(dataOf(await send('post', `/${id}/reopen`)).status).toBe('matured');
    await send('post', `/${id}/withdraw`, { date });
    await age(id, 'withdrawn_at');
    expect(errorOf(await send('post', `/${id}/reopen`))).toEqual(locked);
  });

  it("hides someone else's deposits", async () => {
    const id = await add();
    const luis = (method: Method, path: string, body?: object) =>
      send(method, path, body, luisToken);
    const date = '2026-07-09';
    for (const answer of [
      await luis('get', `/${id}`),
      await luis('patch', `/${id}`, { term: 30 }),
      await luis('delete', `/${id}`),
      await luis('post', `/${id}/withdraw`, { date }),
      await luis('post', `/${id}/reopen`),
      await luis('post', `/${id}/renew`, {}),
      await send('get', `/${UNKNOWN}`),
      await send('get', '/x'),
    ]) {
      expect(errorOf(answer)).toEqual([404, 'NOT_FOUND']);
    }
    expect((await luis('get', '')).body).toMatchObject({ data: [] });
    expect(dataOf<object>(await luis('get', '/summary'))).toMatchObject({
      total: '0.00',
      banks: [],
    });
  });
});
