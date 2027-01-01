import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankAccountsService } from '../src/bank-accounts/bank-accounts.service.js';
import { BankAccountResponseDto } from '../src/bank-accounts/dto/bank-account-response.dto.js';
import type { BankAccountType } from '../src/bank-accounts/dto/bank-account-type.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import {
  AccountType,
  SavingsAccountStatus,
  SavingsMovementType,
} from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const SAVINGS = {
  bankId: 'banco-agricola',
  name: 'Planilla',
  initialBalance: '500',
  date: '2026-01-05',
};
const ACCOUNT = { ...SAVINGS, type: AccountType.Checking as const };
const { Deposit, Withdrawal } = SavingsMovementType;

interface NewAccount {
  type: BankAccountType;
  initialBalance: string;
  countsInitialBalance: boolean;
  overdraftLimit: string;
}

type Method = 'get' | 'post' | 'patch' | 'delete' | 'put';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = BankAccountResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};
const failure = (status: number, code: string) => ({
  status,
  body: { error: { code } },
});

describe('Bank accounts (e2e)', () => {
  let app: INestApplication<App>;
  let service: BankAccountsService;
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

  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    const { accessToken } = await app.get(TokenService).issue(user.id);
    return [user, accessToken];
  };

  const add = async (change: Partial<NewAccount> = {}) =>
    (await service.create(ana.id, { ...ACCOUNT, ...change })).id;
  const addSavings = async () => {
    return (await app.get(SavingsService).create(ana.id, SAVINGS)).id;
  };
  const balanceOf = async (id: string) => {
    const account = await service.get(ana.id, id);
    return (await service.sumsOf([account], '2026-02-15')).get(id)?.balance;
  };
  const summary = (month = '2026-02') => monthTotals(app, ana.id, month);
  const transact = (body: object) =>
    call('post', '/transactions', {
      type: 'expense',
      amount: '40',
      date: '2026-02-10',
      ...body,
    });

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
    service = app.get(BankAccountsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('records, reads, corrects, closes and deletes an account', async () => {
    const created = await call('post', '/bank-accounts', ACCOUNT);
    expect(created.status).toBe(201);
    const account = dataOf(created);
    // The exact body: no owner and no interest.
    expect(account).toEqual({
      id: expect.any(String) as string,
      type: 'checking',
      bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
      name: 'Planilla',
      lastFourDigits: null,
      balance: '500.00',
      initialBalance: '500.00',
      countsInitialBalance: true,
      overdraftLimit: null,
      overdraftUsed: '0.00',
      available: '500.00',
      date: '2026-01-05',
      status: 'active',
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/bank-accounts/${account.id}`;
    const simplified = { type: 'simplified' };
    expect(dataOf(await call('patch', path, simplified))).toMatchObject(
      simplified,
    );
    const closed = { status: 'closed' };
    expect(await call('patch', path, closed)).toMatchObject(
      failure(409, 'CLOSED_ACCOUNT_WITH_MONEY'),
    );
    const empty = { ...closed, initialBalance: '0' };
    expect(dataOf(await call('patch', path, empty))).toMatchObject(closed);
    expect((await call('delete', path)).status).toBe(200);
    expect((await call('get', path)).status).toBe(404);
  });

  it('takes only its two types, and no interest', async () => {
    for (const change of [{ type: 'savings' }, { interestRate: '3' }]) {
      const response = await call('post', '/bank-accounts', {
        ...ACCOUNT,
        ...change,
      });
      expect(response.status).toBe(400);
    }
    const interest = { type: 'interest', amount: '1', date: '2026-02-01' };
    const path = `/bank-accounts/${await add()}/movements`;
    expect((await call('post', path, interest)).status).toBe(400);
  });

  it('keeps apart the savings and the accounts of others', async () => {
    const [id, savings] = [await add(), await addSavings()];
    await add({ type: AccountType.Simplified, initialBalance: '20' });
    expect((await call('get', `/savings-accounts/${id}`)).status).toBe(404);
    const goal = { name: 'Viaje', amount: '10' };
    const goals = await call('post', `/savings-accounts/${id}/goals`, goal);
    expect(goals.status).toBe(404);
    expect((await call('get', `/bank-accounts/${savings}`)).status).toBe(404);
    const other = await call(
      'get',
      `/bank-accounts/${id}`,
      undefined,
      luisToken,
    );
    expect(other.status).toBe(404);

    const total = async (path: string) =>
      dataOf<{ total: string }>(await call('get', `${path}/summary?limit=1`))
        .total;
    expect(await total('/bank-accounts')).toBe('520.00');
    expect(await total('/savings-accounts')).toBe('500.00');
    const list = async (path: string) =>
      dataOf<object[]>(await call('get', path)).length;
    expect(await list('/bank-accounts')).toBe(2);
    expect(await list('/bank-accounts?type=simplified')).toBe(1);
    expect(await list('/savings-accounts')).toBe(1);
  });

  it('counts its money once, as available', async () => {
    const id = await add();
    await add({ initialBalance: '70', countsInitialBalance: false });
    expect(await summary('2026-01')).toMatchObject({
      previousBalance: '0.00',
      initialBalances: '500.00',
      income: '0.00',
      balance: '500.00',
    });
    await transact({ type: 'income', amount: '1000', bankAccountId: id });
    await transact({ bankAccountId: id });
    for (const [type, amount] of [
      [Deposit, '25'],
      [Withdrawal, '100'],
    ] as const) {
      const movement = { type, amount, date: '2026-02-11' };
      await service.addMovement(ana.id, id, movement);
    }
    expect(await balanceOf(id)).toBe('1385.00');
    expect(await summary()).toMatchObject({
      previousBalance: '500.00',
      initialBalances: '0.00',
      income: '1000.00',
      expense: '40.00',
      savingsDeposits: '0.00',
      savingsWithdrawals: '0.00',
      balance: '1460.00',
    });

    // To the savings: only the deposit there counts.
    const money = { amount: '200', date: '2026-02-12' };
    await service.addMovement(ana.id, id, { ...money, type: Withdrawal });
    const savings = await addSavings();
    await app
      .get(SavingsService)
      .addMovement(ana.id, savings, { ...money, type: Deposit });
    expect(await summary()).toMatchObject({
      savingsDeposits: '200.00',
      balance: '1260.00',
    });
  });

  it('follows its income and its expense', async () => {
    const [id, other] = [
      await add({ initialBalance: '0' }),
      await add({ initialBalance: '0' }),
    ];
    const created = await transact({ type: 'income', bankAccountId: id });
    const income = dataOf<TransactionResponseDto>(created);
    expect(income).toMatchObject({
      savingsAccount: null,
      bankAccount: { id, name: 'Planilla' },
    });
    const movements = await call('get', `/bank-accounts/${id}/movements`);
    const [deposit] = dataOf<{ id: string }[]>(movements);
    expect(deposit).toMatchObject({ type: 'deposit', paidFor: 'income' });
    const own = `/bank-accounts/${id}/movements/${deposit?.id ?? ''}`;
    expect(await call('delete', own)).toMatchObject(
      failure(409, 'PAYMENT_WITHDRAWAL'),
    );

    const path = `/transactions/${income.id}`;
    await call('patch', path, { bankAccountId: other });
    expect([await balanceOf(id), await balanceOf(other)]).toEqual([
      '0.00',
      '40.00',
    ]);
    // The null of the other kind leaves it where it was.
    await call('patch', path, { amount: '50', savingsAccountId: null });
    expect(await balanceOf(other)).toBe('50.00');

    // What was already spent can't leave the account.
    const spent = await transact({ amount: '45', bankAccountId: other });
    const noFunds = failure(400, 'INSUFFICIENT_FUNDS');
    expect(await call('patch', path, { amount: '10' })).toMatchObject(noFunds);
    expect(await call('patch', path, { bankAccountId: id })).toMatchObject(
      noFunds,
    );
    expect(await call('delete', path)).toMatchObject(noFunds);
    expect(await balanceOf(other)).toBe('5.00');

    const expense = dataOf<TransactionResponseDto>(spent).id;
    const transactions = app.get(TransactionsService);
    await transactions.delete(ana.id, expense);
    expect(await balanceOf(other)).toBe('50.00');
    await transactions.delete(ana.id, income.id);
    expect(await balanceOf(other)).toBe('0.00');
  });

  it('turns the deposit into a withdrawal with the type', async () => {
    const id = await add();
    const created = await transact({ type: 'income', bankAccountId: id });
    const path = `/transactions/${dataOf<TransactionResponseDto>(created).id}`;
    expect(await balanceOf(id)).toBe('540.00');
    await call('patch', path, { type: 'expense' });
    expect(await balanceOf(id)).toBe('460.00');
    await call('patch', path, { bankAccountId: null });
    expect(await balanceOf(id)).toBe('500.00');
  });

  it('rejects an account that cannot be used', async () => {
    const [id, savings] = [await add(), await addSavings()];
    const both = { bankAccountId: id, savingsAccountId: savings };
    expect(await transact(both)).toMatchObject(failure(400, 'TWO_ACCOUNTS'));
    expect(await transact({ bankAccountId: savings })).toMatchObject(
      failure(400, 'BANK_ACCOUNT_NOT_FOUND'),
    );
    expect(await transact({ savingsAccountId: id })).toMatchObject(
      failure(400, 'SAVINGS_ACCOUNT_NOT_FOUND'),
    );
    const points = { paymentMethod: 'points', points: '5', amount: '1' };
    const card = dataOf<{ id: string }>(
      await call('post', '/credit-cards', {
        bankId: 'banco-agricola',
        name: 'Visa',
        creditLimit: '500',
        interestRate: '36',
        closingDay: 5,
        paymentDay: 25,
        date: '2026-01-05',
      }),
    );
    expect(
      await transact({
        ...points,
        type: 'income',
        creditCardId: card.id,
        bankAccountId: id,
      }),
    ).toMatchObject(failure(400, 'INVALID_BANK_ACCOUNT_PAYMENT'));
    expect(await transact({ amount: '501', bankAccountId: id })).toMatchObject(
      failure(400, 'INSUFFICIENT_FUNDS'),
    );
    expect(await balanceOf(id)).toBe('500.00');
  });

  it('goes below zero only up to the overdraft of a checking account', async () => {
    const id = await add({ initialBalance: '100', overdraftLimit: '200' });
    const path = `/bank-accounts/${id}`;
    const noFunds = failure(400, 'INSUFFICIENT_FUNDS');
    const over = { amount: '300.01', bankAccountId: id };
    expect(await transact(over)).toMatchObject(noFunds);
    const spent = await transact({ amount: '250', bankAccountId: id });
    expect(spent.status).toBe(201);
    expect(dataOf(await call('get', path))).toMatchObject({
      balance: '-150.00',
      overdraftLimit: '200.00',
      overdraftUsed: '150.00',
      available: '50.00',
    });
    // The expense already took it from the balance, and nothing else does.
    expect((await summary()).balance).toBe('-150.00');

    for (const overdraftLimit of ['149.99', null]) {
      expect(await call('patch', path, { overdraftLimit })).toMatchObject(
        noFunds,
      );
    }
    expect(await call('patch', path, { status: 'closed' })).toMatchObject(
      noFunds,
    );

    const pay = { type: 'income', amount: '150', bankAccountId: id };
    await transact(pay);
    await service.update(ana.id, id, { status: SavingsAccountStatus.Closed });
    // It can't owe once it's closed, though it has a limit.
    const expense = dataOf<TransactionResponseDto>(spent).id;
    expect(
      await call('patch', `/transactions/${expense}`, { amount: '251' }),
    ).toMatchObject(noFunds);
    expect(await balanceOf(id)).toBe('0.00');
  });

  it('has no overdraft in a simplified account', async () => {
    const simplified = { type: 'simplified' };
    const notAllowed = failure(400, 'OVERDRAFT_NOT_ALLOWED');
    const limit = { overdraftLimit: '200' };
    expect(
      await call('post', '/bank-accounts', {
        ...ACCOUNT,
        ...simplified,
        ...limit,
      }),
    ).toMatchObject(notAllowed);
    const path = `/bank-accounts/${await add(limit)}`;
    expect(await call('patch', path, simplified)).toMatchObject(notAllowed);
    const none = { ...simplified, overdraftLimit: null };
    expect(dataOf(await call('patch', path, none))).toMatchObject(none);
  });

  it('pays each debt, and takes only its own money', async () => {
    const id = await add({ initialBalance: '1000' });
    const date = '2026-02-10';
    const create = async (path: string, body: object) =>
      dataOf<{ id: string }>(await call('post', path, body)).id;
    const loan = await create('/loans', {
      direction: 'borrowed',
      person: { firstName: 'Rosa', lastName: 'Pérez' },
      amount: '300',
      installmentAmount: '50',
      frequency: 'monthly',
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
    });
    const credit = await create('/bank-credits', {
      bankId: 'banco-agricola',
      amount: '300',
      interestRate: '0',
      term: 12,
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
    });
    const card = await create('/credit-cards', {
      bankId: 'banco-agricola',
      name: 'Visa',
      creditLimit: '500',
      interestRate: '36',
      closingDay: 5,
      paymentDay: 25,
      initialBalance: '300',
      date: '2026-01-05',
    });
    const pawn = await create('/pawns', {
      item: 'Laptop',
      amount: '300',
      date: '2026-01-10',
      dueDate: '2026-04-10',
    });
    const before = await summary();

    const pay = { amount: '50', date, bankAccountId: id };
    const paid = [
      await call('post', `/loans/${loan}/movements`, {
        ...pay,
        type: 'payment',
      }),
      await call('post', `/bank-credits/${credit}/payments`, pay),
      await call('post', `/credit-cards/${card}/payments`, {
        ...pay,
        type: 'other',
      }),
      await call('post', `/pawns/${pawn}/payments`, pay),
      await call('post', `/loans/${loan}/payoff`, { date, bankAccountId: id }),
    ];
    for (const response of paid) {
      expect(response.status).toBe(201);
      expect(dataOf<object>(response)).toMatchObject({
        savingsAccount: null,
        bankAccount: { id },
      });
    }
    expect(await balanceOf(id)).toBe('550.00');
    // The loan is paid in full, so it stopped counting: 300 less, and no more.
    const after = await summary();
    expect(Number(before.balance) - Number(after.balance)).toBe(300 + 150);
    expect(after.savingsWithdrawals).toBe('0.00');
  });

  it('opens a term deposit and gets its money back', async () => {
    const id = await add({ initialBalance: '1000' });
    const opened = await call('post', '/term-deposits', {
      bankId: 'banco-agricola',
      amount: '600',
      interestRate: '5',
      term: 30,
      date: '2026-01-10',
      bankAccountId: id,
    });
    const deposit = dataOf<{ id: string }>(opened);
    expect(deposit).toMatchObject({ bankAccount: { id } });
    expect(await balanceOf(id)).toBe('400.00');
    expect((await summary('2026-01')).balance).toBe('400.00');

    const path = `/term-deposits/${deposit.id}`;
    const withdrawn = await call('post', `${path}/withdraw`, {
      date: '2026-02-10',
      amount: '602',
      bankAccountId: id,
    });
    expect(dataOf<object>(withdrawn)).toMatchObject({
      payoutAccount: null,
      payoutBankAccount: { id },
    });
    expect(await balanceOf(id)).toBe('1002.00');
    expect((await summary()).balance).toBe('1002.00');
    expect((await call('post', `${path}/reopen`)).status).toBeLessThan(300);
    expect(await balanceOf(id)).toBe('400.00');
  });

  it('locks its amounts after 3 months, but not its name', async () => {
    const id = await add();
    const { id: movement } = await service.addMovement(ana.id, id, {
      type: Deposit,
      amount: '5',
      date: '2026-02-01',
    });
    for (const table of ['savings_accounts', 'savings_movements']) {
      await app
        .get(DataSource)
        .query(
          `UPDATE "${table}" SET "created_at" = now() - INTERVAL '3 months'`,
        );
    }
    const path = `/bank-accounts/${id}`;
    const locked = failure(409, 'RECORD_LOCKED');
    for (const change of [
      { initialBalance: '1' },
      { countsInitialBalance: false },
    ]) {
      expect(await call('patch', path, change)).toMatchObject(locked);
    }
    expect((await call('patch', path, { name: 'Otra' })).status).toBe(200);
    expect(await call('delete', path)).toMatchObject(locked);
    expect(await call('delete', `${path}/movements/${movement}`)).toMatchObject(
      locked,
    );
  });

  it('keeps the receipt of a movement', async () => {
    const id = await add();
    const movements = `/bank-accounts/${id}/movements`;
    const { id: movement } = dataOf(
      await call('post', movements, {
        type: Withdrawal,
        amount: '5',
        date: '2026-02-01',
      }),
    );
    const upload = (kind: string) =>
      request(app.getHttpServer())
        .put(`/api/v1/${kind}/${id}/movements/${movement}/attachment`)
        .set('Authorization', `Bearer ${anaToken}`)
        .attach('file', Buffer.from('%PDF-1.4\n%%EOF'), 'recibo.pdf');
    expect((await upload('savings-accounts')).status).toBe(404);
    expect((await upload('bank-accounts')).status).toBe(200);
    const [listed] = dataOf<object[]>(await call('get', movements));
    expect(listed).toMatchObject({ attachment: { name: 'recibo.pdf' } });

    const receipt = `${movements}/${movement}/attachment`;
    expect((await call('get', receipt)).headers['content-type']).toBe(
      'application/pdf',
    );
    expect((await call('delete', receipt)).status).toBe(200);
    expect((await call('get', receipt)).status).toBe(404);
    await call('delete', `${movements}/${movement}`);
    expect(dataOf<object[]>(await call('get', movements))).toEqual([]);
  });
});
