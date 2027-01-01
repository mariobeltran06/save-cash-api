import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import {
  InterestPeriod,
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { Loan } from '../src/loans/loan.entity.js';
import { LoansService } from '../src/loans/loans.service.js';
import { SummaryResponseDto } from '../src/transactions/dto/summary-response.dto.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { User } from '../src/users/user.entity.js';

const PATH = '/api/v1/transactions';
const GROCERIES = {
  type: TransactionType.Expense,
  amount: '25.5',
  date: '2026-01-15',
  description: ' Supermercado ',
};

const dataOf = ({ body }: Response): TransactionResponseDto => {
  const { data } = body as SuccessEnvelope<TransactionResponseDto>;
  if (!data) throw new Error('The response has no data');
  return data;
};

const descriptionsOf = ({ body }: Response) =>
  (body as SuccessEnvelope<TransactionResponseDto[]>).data?.map(
    ({ description }) => description,
  );

describe('Transactions (e2e)', () => {
  let app: INestApplication<App>;
  let ana: User;
  let luis: User;
  let anaToken: string;
  let luisToken: string;

  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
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

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [luis, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
  });

  it('records, reads, corrects and deletes a transaction', async () => {
    const created = await send('post', '', GROCERIES);
    expect(created.status).toBe(201);
    const transaction = dataOf(created);
    // The exact body: no owner.
    expect(transaction).toEqual({
      id: expect.any(String) as string,
      type: 'expense',
      amount: '25.50',
      date: '2026-01-15',
      category: null,
      paymentMethod: 'cash',
      points: null,
      creditCard: null,
      pawnId: null,
      recurringTransactionId: null,
      accountIssue: null,
      description: 'Supermercado',
      remittanceSender: null,
      remittanceCountry: null,
      remittanceChannel: null,
      savingsAccount: null,
      bankAccount: null,
      attachment: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${transaction.id}`;
    expect(dataOf(await send('get', path))).toEqual(transaction);

    const corrected = await send('patch', path, {
      amount: '30',
      description: null,
    });
    expect(dataOf(corrected)).toMatchObject({
      type: 'expense',
      amount: '30.00',
      date: '2026-01-15',
      description: null,
    });
    const untouched = await send('patch', path, {});
    expect(dataOf(untouched)).toEqual(dataOf(corrected));

    const deleted = await send('delete', path);
    expect(deleted.status).toBe(200);
    const { status } = await send('get', path);
    expect(status).toBe(404);
  });

  it('keeps who sent a remittance, only in an income', async () => {
    const remittance = {
      remittanceSender: 'Tía Rosa',
      remittanceCountry: 'US',
      remittanceChannel: 'Western Union',
    };
    const none = {
      remittanceSender: null,
      remittanceCountry: null,
      remittanceChannel: null,
    };
    const income = { ...GROCERIES, type: 'income', ...remittance };
    const created = dataOf(
      await send('post', '', { ...income, remittanceCountry: 'us' }),
    );
    expect(created).toMatchObject(remittance);
    const path = `/${created.id}`;

    const corrected = await send('patch', path, { remittanceChannel: null });
    expect(dataOf(corrected)).toMatchObject({
      ...remittance,
      remittanceChannel: null,
    });
    const wrong = await send('patch', path, {
      type: 'expense',
      remittanceSender: 'Tía Rosa',
    });
    expect(wrong.status).toBe(400);
    const nowhere = await send('patch', path, { remittanceCountry: 'ZZ' });
    expect(nowhere.body).toMatchObject({
      error: { code: 'COUNTRY_NOT_FOUND' },
    });
    const spent = await send('patch', path, { type: 'expense' });
    expect(dataOf(spent)).toMatchObject({ type: 'expense', ...none });
  });

  it('hides the transactions of other users', async () => {
    const { id } = dataOf(await send('post', '', GROCERIES));

    const answers = [
      await send('get', `/${id}`, undefined, luisToken),
      await send('patch', `/${id}`, { amount: '1' }, luisToken),
      await send('delete', `/${id}`, undefined, luisToken),
    ];
    const list = await send('get', '', undefined, luisToken);

    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
    expect(list.body).toMatchObject({ data: [] });
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      amount: '25.50',
    });
  });

  it('lists by date and then by last recorded, with filters and pages', async () => {
    const service = app.get(TransactionsService);
    const record = async (
      type: TransactionType,
      date: string,
      description: string,
    ) => {
      await service.create(ana.id, {
        type,
        amount: '1',
        date,
        description,
      });
      // The ids order by millisecond.
      await new Promise((resolve) => setTimeout(resolve, 2));
    };
    await record(TransactionType.Income, '2026-01-31', 'salary');
    await record(TransactionType.Expense, '2026-01-01', 'first');
    await record(TransactionType.Expense, '2026-01-01', 'second');
    await record(TransactionType.Expense, '2026-01-01', 'third');
    await record(TransactionType.Expense, '2025-12-31', 'before');
    await record(TransactionType.Expense, '2026-02-01', 'after');

    const january = '?from=2026-01-01&to=2026-01-31';
    const all = await send('get');
    const month = await send('get', january);
    const spent = await send('get', `${january}&type=expense&limit=2`);
    const { meta } = spent.body as SuccessEnvelope<unknown>;
    const rest = await send(
      'get',
      `${january}&type=expense&limit=2&cursor=${meta?.nextCursor ?? ''}`,
    );

    const inJanuary = ['salary', 'third', 'second', 'first'];
    expect(descriptionsOf(all)).toEqual(['after', ...inJanuary, 'before']);
    expect(descriptionsOf(month)).toEqual(inJanuary);
    expect(descriptionsOf(spent)).toEqual(['third', 'second']);
    expect(descriptionsOf(rest)).toEqual(['first']);
    expect(rest.body).toMatchObject({ meta: { hasMore: false } });
  });

  it('changes and deletes only what was recorded less than 3 months ago', async () => {
    const service = app.get(TransactionsService);
    // An old date is fine: what counts is when it was recorded.
    const recent = await service.create(ana.id, {
      ...GROCERIES,
      date: '2020-01-01',
    });
    const old = await service.create(ana.id, GROCERIES);
    const record = (id: string, age: string) =>
      app
        .get(DataSource)
        .query(
          `UPDATE "transactions" SET "created_at" = now() - $2::interval WHERE "id" = $1`,
          [id, age],
        );
    await record(recent.id, '3 months -1 minute');
    await record(old.id, '3 months');

    const change = { amount: '1' };
    const changed = await send('patch', `/${recent.id}`, change);
    expect(dataOf(changed).amount).toBe('1.00');
    expect(await send('patch', `/${old.id}`, change)).toMatchObject({
      status: 409,
      body: { error: { code: 'RECORD_LOCKED' } },
    });
    expect(dataOf(await send('get', `/${old.id}`)).amount).toBe('25.50');
    expect((await send('delete', `/${recent.id}`)).status).toBe(200);
    expect(await send('delete', `/${old.id}`)).toMatchObject({
      status: 409,
      body: { error: { code: 'RECORD_LOCKED' } },
    });
    // It isn't hers to know about.
    const other = await send('delete', `/${old.id}`, undefined, luisToken);
    expect(other.status).toBe(404);
  });

  it('rejects invalid filters', async () => {
    for (const query of ['?type=gasto', '?from=ayer', '?to=2026-02-30']) {
      expect(await send('get', query)).toMatchObject({
        body: { error: { code: 'VALIDATION_ERROR' } },
      });
    }
  });

  it('adds up a month and its expenses by category', async () => {
    const service = app.get(TransactionsService);
    const { Expense, Income } = TransactionType;
    const categories = app.get(CategoriesService);
    const food = await categories.create(ana.id, {
      type: Expense,
      name: 'Mercado',
    });
    const unused = await categories.create(ana.id, {
      type: Expense,
      name: 'Viajes',
    });
    const salary = await categories.create(ana.id, {
      type: Income,
      name: 'Sueldo',
    });
    const record = (
      type: TransactionType,
      amount: string,
      date: string,
      categoryId?: string,
      userId = ana.id,
    ) => service.create(userId, { type, amount, date, categoryId });
    await record(Income, '100', '2028-02-01', salary.id);
    await record(Income, '0.10', '2028-02-15');
    // 0.1 + 0.2 isn't 0.3 in floating point.
    await record(Expense, '0.10', '2028-02-01', food.id);
    await record(Expense, '0.20', '2028-02-29', food.id);
    await record(Expense, '150', '2028-02-10');
    // Before the month, after it, or of someone else.
    await record(Expense, '7', '2028-01-31', food.id);
    await record(Income, '2.50', '2026-05-01', salary.id);
    await record(Income, '6', '2026-05-01', undefined, luis.id);
    await record(Income, '9', '2028-03-01', salary.id);
    await record(Expense, '8', '2028-03-01', unused.id);
    await record(Expense, '5', '2028-02-10', undefined, luis.id);

    const summary = await send('get', '/summary?month=2028-02');
    expect(summary.status).toBe(200);
    expect((summary.body as SuccessEnvelope<SummaryResponseDto>).data).toEqual({
      month: '2028-02',
      previousBalance: '-4.50',
      income: '100.10',
      expense: '150.30',
      loansIn: '0.00',
      loansOut: '0.00',
      initialBalances: '0.00',
      savingsDeposits: '0.00',
      savingsWithdrawals: '0.00',
      balance: '-54.70',
      expensesByCategory: [
        { category: null, total: '150.00' },
        { category: { id: food.id, name: 'Mercado' }, total: '0.30' },
      ],
    });

    const first = await send('get', '/summary?month=2028-02&limit=1');
    const { meta } = first.body as SuccessEnvelope<SummaryResponseDto>;
    expect(first.body).toMatchObject({
      data: {
        expense: '150.30',
        expensesByCategory: [{ category: null, total: '150.00' }],
      },
      meta: { limit: 1, hasMore: true },
    });
    const cursor = `cursor=${meta?.nextCursor ?? ''}`;
    const next = await send('get', `/summary?month=2028-02&${cursor}`);
    expect(next.body).toMatchObject({
      data: {
        expense: '150.30',
        expensesByCategory: [{ category: { id: food.id }, total: '0.30' }],
      },
      meta: { nextCursor: null, hasMore: false },
    });
    // The cursor is only for its month.
    const other = await send('get', `/summary?month=2028-03&${cursor}`);
    expect(other.body).toMatchObject({ error: { code: 'INVALID_CURSOR' } });
  });

  it('adds up months with only incomes or with nothing', async () => {
    await app.get(TransactionsService).create(ana.id, {
      type: TransactionType.Income,
      amount: '5',
      date: '2026-12-31',
    });

    expect(await send('get', '/summary?month=2026-12')).toMatchObject({
      body: {
        data: {
          previousBalance: '0.00',
          income: '5.00',
          expense: '0.00',
          balance: '5.00',
          expensesByCategory: [],
        },
      },
    });
    expect(await send('get', '/summary?month=2027-02')).toMatchObject({
      body: {
        data: {
          previousBalance: '5.00',
          income: '0.00',
          expense: '0.00',
          balance: '5.00',
          expensesByCategory: [],
        },
      },
    });
    expect(await send('get', '/summary?month=2026-11')).toMatchObject({
      body: {
        data: {
          previousBalance: '0.00',
          income: '0.00',
          expense: '0.00',
          balance: '0.00',
          expensesByCategory: [],
        },
      },
    });
  });

  it('adds to the balance the money that comes and goes in loans', async () => {
    const loans = app.get(LoansService);
    const lend = (direction: LoanDirection, amount: string, userId = ana.id) =>
      loans.create(userId, {
        direction,
        person: { firstName: 'Rosa', lastName: 'Pérez' },
        amount,
        installmentAmount: '10',
        frequency: LoanFrequency.Monthly,
        date: '2028-01-31',
        firstPaymentDate: '2028-02-28',
      });
    const { Addition, Payment } = LoanMovementType;
    const move = (
      { id }: Loan,
      type: LoanMovementType,
      amount: string,
      date: string,
    ) => loans.addMovement(ana.id, id, { type, amount, date });
    const borrowed = await lend(LoanDirection.Borrowed, '500');
    const lent = await lend(LoanDirection.Lent, '80');
    await lend(LoanDirection.Borrowed, '999', luis.id);
    await move(borrowed, Addition, '100', '2028-02-01');
    await move(borrowed, Payment, '50', '2028-02-28');
    await move(lent, Addition, '5', '2028-02-10');
    await move(lent, Payment, '30', '2028-02-29');
    await move(lent, Payment, '1', '2028-03-01');
    await app.get(TransactionsService).create(ana.id, {
      type: TransactionType.Income,
      amount: '7',
      date: '2028-02-02',
    });

    expect(await send('get', '/summary?month=2028-02')).toMatchObject({
      body: {
        data: {
          previousBalance: '420.00',
          income: '7.00',
          expense: '0.00',
          loansIn: '130.00',
          loansOut: '55.00',
          balance: '502.00',
        },
      },
    });
  });

  it('leaves out the loans that are paid or that the user excludes', async () => {
    const loans = app.get(LoansService);
    const borrow = (amount: string, affectsBalance?: boolean) =>
      loans.create(ana.id, {
        direction: LoanDirection.Borrowed,
        person: { firstName: 'Rosa', lastName: 'Pérez' },
        amount,
        interestRate: '10',
        interestPeriod: InterestPeriod.Monthly,
        installmentAmount: '10',
        frequency: LoanFrequency.Monthly,
        date: '2028-01-15',
        firstPaymentDate: '2028-02-15',
        affectsBalance,
      });
    const totals = async (month: string) => {
      const response = await send('get', `/summary?month=${month}`);
      const { data } = response.body as SuccessEnvelope<SummaryResponseDto>;
      return [data?.previousBalance, data?.loansIn, data?.loansOut];
    };
    const { id } = await borrow('500');
    const old = await borrow('80', false);

    expect(await totals('2028-01')).toEqual(['0.00', '500.00', '0.00']);
    const payment = await loans.payOff(ana.id, id, { date: '2028-02-20' });
    // Not even the interest, nor in the month of the loan.
    expect(await totals('2028-01')).toEqual(['0.00', '0.00', '0.00']);
    expect(await totals('2028-02')).toEqual(['0.00', '0.00', '0.00']);

    // It counts again when it's owed again.
    await loans.deleteMovement(ana.id, id, payment.id);
    await loans.update(ana.id, old.id, { affectsBalance: true });
    expect(await totals('2028-02')).toEqual(['580.00', '0.00', '0.00']);
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const unknown = '/019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
    const wrong = { amount: 25.5, date: '15/01/2026' };

    const { id: old } = await app
      .get(TransactionsService)
      .create(ana.id, GROCERIES);
    await app
      .get(DataSource)
      .query(`UPDATE "transactions" SET "created_at" = '2020-01-01'`);

    const answers = [
      ['/{id}', 'patch', 409, await send('patch', `/${old}`, { amount: '1' })],
      ['/{id}', 'delete', 409, await send('delete', `/${old}`)],
      ['', 'post', 400, await send('post', '', wrong)],
      ['', 'post', 400, await send('post', '', { ...GROCERIES, isAdmin: 1 })],
      [
        '',
        'post',
        400,
        await send('post', '', {
          ...GROCERIES,
          categoryId: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
        }),
      ],
      [
        '',
        'post',
        400,
        await send('post', '', { ...GROCERIES, remittanceSender: 'Rosa' }),
      ],
      ['', 'post', 401, await send('post', '', GROCERIES, 'x')],
      ['/summary', 'get', 400, await send('get', '/summary')],
      ['/summary', 'get', 400, await send('get', '/summary?month=2026-13')],
      ['/{id}', 'get', 404, await send('get', unknown)],
      ['/{id}', 'get', 404, await send('get', '/not-a-uuid')],
      ['/{id}', 'patch', 400, await send('patch', unknown, wrong)],
      ['/{id}', 'patch', 404, await send('patch', unknown, { amount: '1' })],
      ['/{id}', 'delete', 404, await send('delete', unknown)],
    ] as const;

    for (const [route, method, status, response] of answers) {
      expect(response.status).toBe(status);
      const documented = paths[PATH + route]?.[method]?.responses[status];
      expect(documented).toHaveProperty(
        ['content', 'application/json', 'examples'],
        expect.toSatisfy((examples: Record<string, { value: unknown }>) =>
          Object.values(examples).some(
            ({ value }) =>
              JSON.stringify(value) === JSON.stringify(response.body),
          ),
        ),
      );
    }
  });
});
