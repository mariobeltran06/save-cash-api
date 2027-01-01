import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankAccountsService } from '../src/bank-accounts/bank-accounts.service.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { today } from '../src/common/today.js';
import { configureApp } from '../src/configure-app.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import { CreateRecurringTransactionDto } from '../src/recurring-transactions/dto/create-recurring-transaction.dto.js';
import { RecurringTransactionResponseDto } from '../src/recurring-transactions/dto/recurring-transaction-response.dto.js';
import { recordDue } from '../src/recurring-transactions/record-due.js';
import { RecurringFrequency } from '../src/recurring-transactions/recurring-enums.js';
import { RecurringTransactionsService } from '../src/recurring-transactions/recurring-transactions.service.js';
import {
  AccountType,
  SavingsAccountStatus,
} from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/recurring-transactions';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const RENT = {
  type: TransactionType.Expense,
  name: 'Alquiler',
  amount: '350',
  frequency: RecurringFrequency.Monthly,
  startDate: '2026-01-05',
};
const SALARY = {
  ...RENT,
  type: TransactionType.Income,
  name: 'Salario',
  amount: '800',
};

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = RecurringTransactionResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};
const codeOf = ({ body }: Response) =>
  (body as { error: { code: string } | null }).error?.code;

describe('Recurring transactions (e2e)', () => {
  let app: INestApplication<App>;
  let recurring: RecurringTransactionsService;
  let transactions: TransactionsService;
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
      [method](path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const send = (method: Method, path = '', body?: object, token = anaToken) =>
    call(method, PATH + path, body, token);

  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    const { accessToken } = await app.get(TokenService).issue(user.id);
    return [user, accessToken];
  };

  const setToday = (day: string) => vi.setSystemTime(`${day}T12:00:00Z`);
  /** Any request, of any module, records what is due. */
  const comeBackOn = async (day: string) => {
    setToday(day);
    anaToken = (await app.get(TokenService).issue(ana.id)).accessToken;
    expect((await call('get', '/api/v1/users/me')).status).toBe(200);
  };
  /** As [date, amount, accountIssue], from the oldest one. */
  const recorded = async (recurringTransactionId?: string) => {
    const query = { limit: 100, recurringTransactionId };
    const { items } = await transactions.list(ana.id, query);
    return items
      .map(({ date, amount, accountIssue }) => [date, amount, accountIssue])
      .reverse();
  };
  const addBankAccount = async (initialBalance: string): Promise<string> => {
    const account = await app.get(BankAccountsService).create(ana.id, {
      type: AccountType.Checking,
      bankId: 'banco-agricola',
      name: 'Planilla',
      initialBalance,
      date: '2026-01-01',
    });
    return account.id;
  };
  const balanceOf = async (id: string) => {
    const service = app.get(BankAccountsService);
    const account = await service.get(ana.id, id);
    return (await service.sumsOf([account], today())).get(id)?.balance;
  };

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
    recurring = app.get(RecurringTransactionsService);
    transactions = app.get(TransactionsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('creates, reads, lists and deletes one', async () => {
    const created = await send('post', '', RENT);
    expect(created.status).toBe(201);
    const rent = dataOf(created);
    // The exact body: no owner. January, before today, isn't recorded.
    expect(rent).toEqual({
      id: expect.any(String) as string,
      type: 'expense',
      name: 'Alquiler',
      amount: '350.00',
      category: null,
      creditCard: null,
      savingsAccount: null,
      bankAccount: null,
      remittanceSender: null,
      remittanceCountry: null,
      remittanceChannel: null,
      frequency: 'monthly',
      startDate: '2026-01-05',
      endDate: null,
      status: 'active',
      nextDate: '2026-02-05',
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });
    expect(await recorded()).toEqual([]);

    const path = `/${rent.id}`;
    expect(dataOf(await send('get', path))).toEqual(rent);
    await recurring.create(ana.id, SALARY);
    await recurring.create(ana.id, {
      ...RENT,
      name: 'Curso',
      endDate: '2026-02-02',
    });
    const names = async (query: string) =>
      dataOf<RecurringTransactionResponseDto[]>(await send('get', query)).map(
        ({ name }) => name,
      );
    expect(await names('')).toEqual(['Alquiler', 'Curso', 'Salario']);
    expect(await names('?type=income')).toEqual(['Salario']);
    expect(await names('?status=active&type=expense')).toEqual(['Alquiler']);
    expect(await names('?status=finished')).toEqual(['Curso']);

    for (const method of ['get', 'patch', 'delete'] as const) {
      const body = method === 'patch' ? { amount: '1' } : undefined;
      expect((await send(method, path, body, luisToken)).status).toBe(404);
    }
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
  });

  it('records each date once, and counts it in the balance', async () => {
    const food = await app
      .get(CategoriesService)
      .create(ana.id, { type: TransactionType.Expense, name: 'Casa' });
    const { id, updatedAt } = await recurring.create(ana.id, {
      ...RENT,
      categoryId: food.id,
    });
    await recurring.create(ana.id, SALARY);

    await comeBackOn('2026-04-05');
    // Two requests at once don't record it twice either.
    const { manager } = app.get(DataSource);
    setToday('2026-05-05');
    await Promise.all([1, 2, 3].map(() => recordDue(manager, ana.id)));

    const dates = ['2026-02-05', '2026-03-05', '2026-04-05', '2026-05-05'];
    expect(await recorded(id)).toEqual(
      dates.map((date) => [date, '350.00', null]),
    );
    expect(await recorded()).toHaveLength(8);
    expect(await recurring.get(ana.id, id)).toMatchObject({
      nextDate: '2026-06-05',
      updatedAt,
    });
    expect(await monthTotals(app, ana.id, '2026-03')).toMatchObject({
      previousBalance: '450.00',
      income: '800.00',
      expense: '350.00',
      balance: '900.00',
      expensesByCategory: [{ category: { name: 'Casa' }, total: '350.00' }],
    });
  });

  it('records today at once, and a change only counts from then on', async () => {
    const created = await send('post', '', {
      ...RENT,
      startDate: '2026-02-03',
    });
    const { id, nextDate } = dataOf(created);
    expect(nextDate).toBe('2026-03-03');
    const list = await call('get', '/api/v1/transactions');
    expect(dataOf<TransactionResponseDto[]>(list)).toMatchObject([
      {
        recurringTransactionId: id,
        description: 'Alquiler',
        date: '2026-02-03',
        accountIssue: null,
      },
    ]);

    const path = `/${id}`;
    const changed = await send('patch', path, { amount: '400' });
    expect(dataOf(changed)).toMatchObject({
      amount: '400.00',
      nextDate: '2026-03-03',
    });
    await comeBackOn('2026-03-03');
    const rows = [
      ['2026-02-03', '350.00', null],
      ['2026-03-03', '400.00', null],
    ];
    expect(await recorded()).toEqual(rows);

    // Pausing and going on the same day doesn't repeat it.
    const paused = await send('patch', path, { isPaused: true });
    expect(dataOf(paused)).toMatchObject({ status: 'paused', nextDate: null });
    const resumed = await send('patch', path, { isPaused: false });
    expect(dataOf(resumed).nextDate).toBe('2026-04-03');
    await recurring.update(ana.id, id, { isPaused: true });
    await comeBackOn('2026-05-20');
    await recurring.update(ana.id, id, { isPaused: false });
    expect(await recorded()).toEqual(rows);

    const ended = await send('patch', path, { endDate: '2026-06-03' });
    expect(dataOf(ended)).toMatchObject({ nextDate: '2026-06-03' });
    await comeBackOn('2026-08-20');
    expect(dataOf(await send('get', path)).status).toBe('finished');
    rows.push(['2026-06-03', '400.00', null]);
    expect(await recorded()).toEqual(rows);

    // What it recorded stays.
    await recurring.delete(ana.id, id);
    expect(await recorded()).toEqual(rows);
  });

  it('records each remittance with who sent it, as it was then', async () => {
    const remittance = {
      remittanceSender: 'Tía Rosa',
      remittanceCountry: 'US',
      remittanceChannel: 'Remitly',
    };
    const { id } = await recurring.create(ana.id, { ...SALARY, ...remittance });
    await comeBackOn('2026-02-05');
    const changed = await send('patch', `/${id}`, { remittanceChannel: null });
    expect(dataOf(changed)).toMatchObject({
      ...remittance,
      remittanceChannel: null,
    });
    await comeBackOn('2026-03-05');

    const { items } = await transactions.list(ana.id, { limit: 100 });
    expect(items).toMatchObject([
      { date: '2026-03-05', ...remittance, remittanceChannel: null },
      { date: '2026-02-05', ...remittance },
    ]);
  });

  it('moves the money of its account, the salary before the rent', async () => {
    const bankAccountId = await addBankAccount('0');
    const rent = await recurring.create(ana.id, { ...RENT, bankAccountId });
    await recurring.create(ana.id, { ...SALARY, bankAccountId });
    expect(dataOf(await send('get', `/${rent.id}`))).toMatchObject({
      bankAccount: { id: bankAccountId, name: 'Planilla' },
      savingsAccount: null,
    });

    await comeBackOn('2026-03-05');
    expect(await balanceOf(bankAccountId)).toBe('900.00');
    expect((await recorded(rent.id)).map(([, , issue]) => issue)).toEqual([
      null,
      null,
    ]);
  });

  it('counts an expense that its account cannot pay, and says why', async () => {
    const bankAccountId = await addBankAccount('400');
    const { id } = await recurring.create(ana.id, { ...RENT, bankAccountId });
    await comeBackOn('2026-03-05');
    expect(await recorded()).toEqual([
      ['2026-02-05', '350.00', null],
      ['2026-03-05', '350.00', 'INSUFFICIENT_FUNDS'],
    ]);
    expect(await balanceOf(bankAccountId)).toBe('50.00');
    expect(await monthTotals(app, ana.id, '2026-03')).toMatchObject({
      expense: '350.00',
      balance: '-300.00',
    });

    // The user says how it was paid.
    const [late] = (await transactions.list(ana.id, { limit: 1 })).items;
    const path = `/api/v1/transactions/${late?.id ?? ''}`;
    const renamed = await call('patch', path, { description: 'Marzo' });
    expect(dataOf<TransactionResponseDto>(renamed).accountIssue).toBe(
      'INSUFFICIENT_FUNDS',
    );
    const still = await call('patch', path, { bankAccountId });
    expect(codeOf(still)).toBe('INSUFFICIENT_FUNDS');
    const fixed = await call('patch', path, { bankAccountId: null });
    expect(dataOf<TransactionResponseDto>(fixed).accountIssue).toBeNull();

    // One that is closed can't pay either.
    await recurring.update(ana.id, id, { amount: '50' });
    await comeBackOn('2026-04-05');
    const accounts = app.get(BankAccountsService);
    await accounts.update(ana.id, bankAccountId, {
      status: SavingsAccountStatus.Closed,
    });
    await comeBackOn('2026-05-05');
    expect((await recorded()).slice(2)).toEqual([
      ['2026-04-05', '50.00', null],
      ['2026-05-05', '50.00', 'BANK_ACCOUNT_NOT_FOUND'],
    ]);
  });

  it('pays with a card, savings or cash, and only one of them', async () => {
    const cards = app.get(CreditCardsService);
    const card = await cards.create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Visa',
      creditLimit: '100',
      interestRate: '36',
      closingDay: 5,
      paymentDay: 25,
      date: '2026-01-01',
    });
    const cardId = dataOf<{ id: string }[]>(
      await call('get', '/api/v1/credit-cards'),
    )[0]?.id;
    expect(card).toBeDefined();
    const savings = await app.get(SavingsService).create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Ahorro',
      initialBalance: '1000',
      date: '2026-01-01',
    });
    const { id } = await recurring.create(ana.id, {
      ...RENT,
      creditCardId: cardId,
    });
    // Over the limit too, as any other purchase.
    await comeBackOn('2026-02-05');
    const [bought] = (await transactions.list(ana.id, { limit: 1 })).items;
    expect(bought).toMatchObject({
      paymentMethod: 'credit_card',
      creditCardId: cardId,
      accountIssue: null,
    });

    const path = `/${id}`;
    const choice = { savingsAccountId: savings.id };
    expect(dataOf(await send('patch', path, choice))).toMatchObject({
      creditCard: null,
      savingsAccount: { id: savings.id },
    });
    // Null in the field of another kind takes nothing away.
    const other = await send('patch', path, { bankAccountId: null });
    expect(dataOf(other).savingsAccount?.id).toBe(savings.id);
    await comeBackOn('2026-03-05');
    expect(await monthTotals(app, ana.id, '2026-03')).toMatchObject({
      expense: '350.00',
      savingsWithdrawals: '350.00',
    });
    const cash = await send('patch', path, { savingsAccountId: null });
    expect(dataOf(cash)).toMatchObject({
      creditCard: null,
      savingsAccount: null,
      bankAccount: null,
    });
  });

  it('shows its category and its card, and can go back to cash', async () => {
    const category = await app
      .get(CategoriesService)
      .create(ana.id, { type: TransactionType.Expense, name: 'Casa' });
    const card = await app.get(CreditCardsService).create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Visa',
      lastFourDigits: '4321',
      creditLimit: '100',
      interestRate: '36',
      closingDay: 5,
      paymentDay: 25,
      date: '2026-01-01',
    });
    const created = dataOf(
      await send('post', '', {
        ...RENT,
        categoryId: category.id,
        creditCardId: card.id,
      }),
    );
    expect(created).toMatchObject({
      category: { id: category.id, name: 'Casa' },
      creditCard: { id: card.id, name: 'Visa', lastFourDigits: '4321' },
    });

    const path = `/${created.id}`;
    expect(dataOf(await send('patch', path, {}))).toEqual(created);
    const cash = await send('patch', path, { creditCardId: null });
    expect(dataOf(cash)).toMatchObject({
      category: { id: category.id },
      creditCard: null,
    });
  });

  it('rejects what does not match, as Swagger shows', async () => {
    const { id: savingsAccountId } = await app
      .get(SavingsService)
      .create(ana.id, {
        bankId: 'banco-agricola',
        name: 'Ahorro',
        date: '2026-01-01',
      });
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const documented = JSON.stringify(paths[PATH]?.post?.responses['400']);

    const cases: [object, string][] = [
      [{ ...RENT, endDate: '2026-01-04' }, 'INVALID_END_DATE'],
      [{ ...RENT, categoryId: UNKNOWN }, 'INVALID_CATEGORY'],
      [{ ...RENT, remittanceCountry: 'US' }, 'INVALID_REMITTANCE'],
      [{ ...SALARY, remittanceCountry: 'ZZ' }, 'COUNTRY_NOT_FOUND'],
      [{ ...RENT, creditCardId: UNKNOWN }, 'CREDIT_CARD_NOT_FOUND'],
      [{ ...SALARY, creditCardId: UNKNOWN }, 'INVALID_PAYMENT_METHOD'],
      [{ ...RENT, bankAccountId: savingsAccountId }, 'BANK_ACCOUNT_NOT_FOUND'],
      [{ ...SALARY, savingsAccountId }, 'INVALID_SAVINGS_PAYMENT'],
      [{ ...RENT, savingsAccountId, bankAccountId: UNKNOWN }, 'TWO_ACCOUNTS'],
      [
        { ...RENT, creditCardId: UNKNOWN, bankAccountId: UNKNOWN },
        'INVALID_BANK_ACCOUNT_PAYMENT',
      ],
    ];
    for (const [body, code] of cases) {
      await expect(
        recurring.create(ana.id, body as CreateRecurringTransactionDto),
      ).rejects.toMatchObject({ errorCode: code });
      expect(documented).toContain(code);
    }
    const luis = await send(
      'post',
      '',
      { ...RENT, savingsAccountId },
      luisToken,
    );
    expect(codeOf(luis)).toBe('SAVINGS_ACCOUNT_NOT_FOUND');
  });

  it('goes on without a category, card or account that is deleted', async () => {
    const categories = app.get(CategoriesService);
    const category = await categories.create(ana.id, {
      type: TransactionType.Expense,
      name: 'Casa',
    });
    const bankAccountId = await addBankAccount('900');
    await recurring.create(ana.id, {
      ...RENT,
      categoryId: category.id,
      bankAccountId,
    });
    await categories.delete(ana.id, category.id);
    await app.get(BankAccountsService).delete(ana.id, bankAccountId);
    await comeBackOn('2026-02-05');
    expect(await recorded()).toEqual([['2026-02-05', '350.00', null]]);
  });
});
