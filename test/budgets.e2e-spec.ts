import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BudgetsService } from '../src/budgets/budgets.service.js';
import {
  BudgetResponseDto,
  BudgetsResponseDto,
} from '../src/budgets/dto/budget-response.dto.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { Category } from '../src/categories/category.entity.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import { PaymentMethod } from '../src/transactions/payment-method.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';

const PATH = '/api/v1/budgets';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const { Expense, Income } = TransactionType;

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = BudgetsResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Budgets (e2e)', () => {
  let app: INestApplication<App>;
  let ana: User;
  let anaToken: string;
  let luisToken: string;
  let food: Category;
  let transport: Category;
  let salary: Category;

  const send = (
    method: 'get' | 'put' | 'delete',
    path = '',
    body?: object,
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](PATH + path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const setLimit = ({ id }: Category, amount: string) =>
    app.get(BudgetsService).set(ana.id, id, { amount });
  const limitsIn = async (month: string) => {
    const query = { month, limit: 20 };
    const { data } = await app.get(BudgetsService).list(ana.id, query);
    return data.budgets.map(({ amount }) => amount);
  };
  const spend = (amount: string, date: string, categoryId?: string) =>
    app
      .get(TransactionsService)
      .create(ana.id, { type: Expense, amount, date, categoryId });

  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    const { accessToken } = await app.get(TokenService).issue(user.id);
    return [user, accessToken];
  };

  /** Goes to noon of that day, with a token that hasn't expired. */
  const comeBackOn = async (day: string) => {
    vi.setSystemTime(`${day}T12:00:00Z`);
    anaToken = (await app.get(TokenService).issue(ana.id)).accessToken;
  };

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
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
    const categories = app.get(CategoriesService);
    food = await categories.create(ana.id, { type: Expense, name: 'Comida' });
    transport = await categories.create(ana.id, { type: Expense, name: 'Bus' });
    salary = await categories.create(ana.id, { type: Income, name: 'Sueldo' });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('sets a limit, changes it and removes it', async () => {
    await spend('170.50', '2026-02-10', food.id);

    const set = await send('put', `/${food.id}`, { amount: '200' });
    expect(set.status).toBe(200);
    expect(dataOf<BudgetResponseDto>(set)).toEqual({
      category: { id: food.id, name: 'Comida' },
      amount: '200.00',
      spent: '170.50',
      remaining: '29.50',
      usedPercentage: 85,
      status: 'near_limit',
    });
    const changed = await send('put', `/${food.id}`, { amount: '100' });
    expect(dataOf<BudgetResponseDto>(changed)).toMatchObject({
      amount: '100.00',
      remaining: '-70.50',
      status: 'exceeded',
    });

    expect((await send('delete', `/${food.id}`)).status).toBe(200);
    expect(dataOf(await send('get'))).toEqual({
      month: '2026-02',
      amount: '0.00',
      spent: '0.00',
      remaining: '0.00',
      unbudgeted: '170.50',
      budgets: [],
    });
    expect((await send('delete', `/${food.id}`)).status).toBe(404);
  });

  it('adds up the expenses of the month, like the summary', async () => {
    const { id: creditCardId } = await app
      .get(CreditCardsService)
      .create(ana.id, {
        bankId: 'banco-agricola',
        name: 'Visa',
        creditLimit: '500',
        interestRate: '36',
        closingDay: 5,
        paymentDay: 25,
        date: '2026-01-01',
      });
    const transactions = app.get(TransactionsService);
    const ofFood = { date: '2026-02-10', categoryId: food.id, creditCardId };
    await transactions.create(ana.id, {
      ...ofFood,
      type: Expense,
      amount: '30',
      paymentMethod: PaymentMethod.CreditCard,
    });
    // Points aren't money.
    const points = { paymentMethod: PaymentMethod.Points, points: '500' };
    await transactions.create(ana.id, {
      ...points,
      type: Income,
      date: '2026-02-01',
      creditCardId,
    });
    await transactions.create(ana.id, {
      ...ofFood,
      ...points,
      type: Expense,
      amount: '5',
    });
    await transactions.create(ana.id, {
      type: Income,
      amount: '800',
      date: '2026-02-01',
      categoryId: salary.id,
    });
    await spend('1', '2026-01-31', food.id);
    await spend('10', '2026-02-01', food.id);
    await spend('20', '2026-02-28', food.id);
    await spend('2', '2026-03-01', food.id);
    await spend('7', '2026-02-10', transport.id);
    await spend('3.25', '2026-02-10');
    await setLimit(food, '100');

    const data = dataOf(await send('get'));
    const summary = await transactions.summarize(ana.id, {
      month: '2026-02',
      limit: 20,
    });

    expect(data).toMatchObject({
      amount: '100.00',
      spent: '60.00',
      remaining: '40.00',
      unbudgeted: '10.25',
      budgets: [{ spent: '60.00', usedPercentage: 60, status: 'on_track' }],
    });
    expect(summary.data.expense).toBe('70.25');
  });

  it('keeps the limits that the past months had', async () => {
    await setLimit(food, '100');
    await comeBackOn('2026-04-10');
    await setLimit(food, '150');
    await comeBackOn('2026-06-10');
    await app.get(BudgetsService).delete(ana.id, food.id);
    await comeBackOn('2026-08-10');
    await setLimit(food, '80');

    const limits: Record<string, string[]> = {};
    for (const month of ['01', '02', '03', '04', '05', '06', '07', '08']) {
      limits[month] = await limitsIn(`2026-${month}`);
    }

    expect(limits).toEqual({
      '01': [],
      '02': ['100.00'],
      '03': ['100.00'],
      '04': ['150.00'],
      '05': ['150.00'],
      '06': [],
      '07': [],
      '08': ['80.00'],
    });
    expect(await limitsIn('2027-01')).toEqual(['80.00']);
  });

  it('uses the month of El Salvador', async () => {
    // Still February 28 there.
    vi.setSystemTime('2026-03-01T05:59:00Z');
    await setLimit(food, '100');

    expect(await limitsIn('2026-02')).toEqual(['100.00']);
  });

  it('goes by pages, from the most used to the least', async () => {
    await spend('9', '2026-02-10', transport.id);
    await spend('50', '2026-02-10', food.id);
    await setLimit(transport, '10');
    await setLimit(food, '100');

    const first = await send('get', '?month=2026-02&limit=1');
    const { meta } = first.body as SuccessEnvelope<unknown>;
    const cursor = meta?.nextCursor ?? '';
    const next = await send('get', `?month=2026-02&limit=1&cursor=${cursor}`);

    const totals = { amount: '110.00', spent: '59.00', remaining: '51.00' };
    expect(dataOf(first)).toMatchObject({
      ...totals,
      budgets: [{ category: { name: 'Bus' }, usedPercentage: 90 }],
    });
    expect(dataOf(next)).toMatchObject({
      ...totals,
      budgets: [{ category: { name: 'Comida' }, usedPercentage: 50 }],
    });
    expect(dataOf(next).budgets).toHaveLength(1);
  });

  it('hides the budgets of other users', async () => {
    await setLimit(food, '100');
    const path = `/${food.id}`;

    const set = await send('put', path, { amount: '1' }, luisToken);
    const deleted = await send('delete', path, undefined, luisToken);
    const list = await send('get', '', undefined, luisToken);

    expect([set.status, deleted.status]).toEqual([404, 404]);
    expect(dataOf(list).budgets).toEqual([]);
    expect(await limitsIn('2026-02')).toEqual(['100.00']);
  });

  it('deletes the budget with its category', async () => {
    await setLimit(food, '100');
    await app.get(CategoriesService).delete(ana.id, food.id);

    expect(await limitsIn('2026-02')).toEqual([]);
  });

  it('does not find a budget that is deleted right after it is set', async () => {
    vi.spyOn(Repository.prototype, 'query')
      .mockResolvedValueOnce([{}])
      .mockResolvedValueOnce([]);

    await expect(setLimit(food, '100')).rejects.toMatchObject({ status: 404 });
  });

  it('answers the errors that it documents', async () => {
    const amount = '100';
    const answers: ['get' | 'put' | 'delete', Response][] = [
      ['get', await send('get', '?month=2026-13')],
      ['put', await send('put', `/${food.id}`, { amount: '0' })],
      ['put', await send('put', `/${salary.id}`, { amount })],
      ['put', await send('put', `/${UNKNOWN}`, { amount })],
      ['put', await send('put', '/x', { amount })],
      ['delete', await send('delete', `/${food.id}`)],
      ['delete', await send('delete', '/x')],
    ];
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;

    expect(answers.map(([, { status }]) => status)).toEqual([
      400, 400, 404, 404, 404, 404, 404,
    ]);
    for (const [method, { status, body }] of answers) {
      const path = method === 'get' ? PATH : `${PATH}/{categoryId}`;
      const documented = paths[path]?.[method]?.responses[status];
      expect(documented).toMatchObject({
        content: {
          'application/json': { examples: expect.any(Object) as object },
        },
      });
      expect(JSON.stringify(documented)).toContain(JSON.stringify(body));
    }
  });
});
