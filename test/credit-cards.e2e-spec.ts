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
  CardPaymentType,
  InsuranceFrequency,
} from '../src/credit-cards/card-enums.js';
import { CreditCardPayment } from '../src/credit-cards/credit-card-payment.entity.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import { CardPaymentResponseDto } from '../src/credit-cards/dto/card-payment-response.dto.js';
import { CreditCardResponseDto } from '../src/credit-cards/dto/credit-card-response.dto.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { PaymentMethod } from '../src/transactions/payment-method.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/credit-cards';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const VISA = {
  bankId: 'banco-agricola',
  name: 'Visa Oro',
  creditLimit: '1000',
  interestRate: '36.5',
  closingDay: 5,
  paymentDay: 25,
  date: '2026-01-05',
};
const { Minimum, Statement, Total, Other } = CardPaymentType;

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = CreditCardResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Credit cards (e2e)', () => {
  let app: INestApplication<App>;
  let cards: CreditCardsService;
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
  const record = (
    creditCardId: string | null,
    amount: string,
    date: string,
    type = TransactionType.Expense,
  ) => transactions.create(ana.id, { type, amount, date, creditCardId });
  const pay = (id: string, amount: string, date: string) =>
    cards.addPayment(ana.id, id, { type: Other, amount, date });
  const makeOld = (table: string) =>
    app
      .get(DataSource)
      .query(
        `UPDATE "${table}" SET "created_at" = now() - INTERVAL '3 months'`,
      );

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    vi.useFakeTimers({
      toFake: ['Date'],
      now: Date.parse('2026-02-15T12:00Z'),
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    cards = app.get(CreditCardsService);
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

  it('records, reads, corrects and deletes a card', async () => {
    const created = await send('post', '', {
      ...VISA,
      lastFourDigits: '4321',
      insuranceFrequency: 'monthly',
      insuranceAmount: '3.5',
      overdraftAmount: '25',
      initialBalance: '200',
    });
    expect(created.status).toBe(201);
    const card = dataOf(created);
    // The exact body: no owner.
    expect(card).toEqual({
      id: expect.any(String) as string,
      bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
      name: 'Visa Oro',
      lastFourDigits: '4321',
      creditLimit: '1000.00',
      balance: '200.00',
      availableCredit: '800.00',
      statement: {
        closingDate: '2026-02-05',
        dueDate: '2026-02-25',
        amount: '200.00',
        paidAmount: '0.00',
        remainingAmount: '200.00',
        remainingMinimum: null,
        isOverdue: false,
      },
      estimatedCharges: {
        interest: '0.00',
        lateInterest: '0.00',
        overdraft: '0.00',
      },
      extraFinancings: {
        count: 0,
        remainingAmount: '0.00',
        nextPaymentDate: null,
        nextPaymentAmount: null,
      },
      rewards: { cashback: '0.00', points: '0.00', miles: '0.00' },
      nextClosingDate: '2026-03-05',
      interestRate: '36.50',
      lateInterestRate: null,
      overdraftRate: null,
      overdraftAmount: '25.00',
      insuranceFrequency: 'monthly',
      insuranceAmount: '3.50',
      minimumPaymentRate: null,
      closingDay: 5,
      paymentDay: 25,
      initialBalance: '200.00',
      date: '2026-01-05',
      status: 'active',
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${card.id}`;
    // What takes the place of something else clears it.
    const corrected = await send('patch', path, {
      insuranceFrequency: 'none',
      overdraftRate: '5',
      status: 'closed',
    });
    expect(dataOf(corrected)).toMatchObject({
      insuranceAmount: null,
      overdraftRate: '5.00',
      overdraftAmount: null,
      status: 'closed',
      name: 'Visa Oro',
    });
    expect(dataOf(await send('patch', path, {}))).toEqual(dataOf(corrected));

    const bought = await record(card.id, '30', '2026-02-10');
    await pay(card.id, '10', '2026-02-11');
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
    const payments = app.get(DataSource).getRepository(CreditCardPayment);
    expect(await payments.countBy({ cardId: card.id })).toBe(0);
    // It was spent anyway.
    expect(await transactions.get(ana.id, bought.id)).toMatchObject({
      amount: '30.00',
      creditCardId: null,
    });
  });

  it('sums what is owed today and at the closing', async () => {
    const { id } = await cards.create(ana.id, {
      ...VISA,
      minimumPaymentRate: '5',
      initialBalance: '100',
    });
    await record(id, '300', '2026-02-05');
    await record(id, '50', '2026-02-06');
    await record(id, '20', '2026-02-07', TransactionType.Income);
    // Not yet.
    await record(id, '70', '2026-02-16');
    await record(null, '999', '2026-02-01');
    await pay(id, '40', '2026-02-01');
    await pay(id, '10', '2026-02-10');

    const expected = {
      balance: '380.00',
      statement: {
        amount: '360.00',
        paidAmount: '10.00',
        remainingAmount: '350.00',
        remainingMinimum: '8.00',
      },
    };
    expect(dataOf(await send('get', `/${id}`))).toMatchObject(expected);

    await cards.create(ana.id, { ...VISA, bankId: 'bac', date: '2026-01-06' });
    const listed = dataOf<CreditCardResponseDto[]>(await send('get'));
    expect(listed).toMatchObject([{ balance: '0.00' }, expected]);
    const some = await send('get', '?bankId=bac&status=active');
    expect(dataOf<CreditCardResponseDto[]>(some)).toHaveLength(1);
    const closed = await send('get', '?status=closed');
    expect(dataOf<CreditCardResponseDto[]>(closed)).toEqual([]);
  });

  it('pays the minimum, the statement, the total or something else', async () => {
    const { id } = await cards.create(ana.id, {
      ...VISA,
      minimumPaymentRate: '5',
    });
    await record(id, '200', '2026-02-01');
    await record(id, '30', '2026-02-08');
    const payWith = (body: object) => send('post', `/${id}/payments`, body);
    const date = '2026-02-10';

    const minimum = await payWith({ type: Minimum, date });
    expect(minimum.status).toBe(201);
    expect(dataOf<CardPaymentResponseDto>(minimum)).toEqual({
      id: expect.any(String) as string,
      type: 'minimum',
      paymentMethod: 'cash',
      amount: '10.00',
      date,
      description: null,
      savingsAccount: null,
      bankAccount: null,
      attachment: null,
      createdAt: expect.any(String) as string,
    });
    const answers = [
      await payWith({ type: Statement, date }),
      // What the user says is what counts.
      await payWith({ type: Other, amount: '5', date }),
      await payWith({ type: Total, date }),
    ];
    expect(
      answers.map((answer) => dataOf<CardPaymentResponseDto>(answer).amount),
    ).toEqual(['190.00', '5.00', '25.00']);
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      balance: '0.00',
      statement: { remainingAmount: '0.00', remainingMinimum: '0.00' },
    });

    const payments = dataOf<CardPaymentResponseDto[]>(
      await send('get', `/${id}/payments`),
    );
    expect(payments).toHaveLength(4);
    const total = payments.find(({ type }) => type === Total);
    const last = `/${id}/payments/${total?.id ?? ''}`;
    expect((await send('delete', last)).status).toBe(200);
    expect(dataOf(await send('get', `/${id}`)).balance).toBe('25.00');
  });

  it('says how each transaction was paid', async () => {
    const { id } = await cards.create(ana.id, {
      ...VISA,
      lastFourDigits: '4321',
    });
    const path = '/api/v1/transactions';
    const expense = { type: 'expense', amount: '5', date: '2026-02-01' };
    const bought = dataOf<TransactionResponseDto>(
      await call('post', path, {
        ...expense,
        paymentMethod: PaymentMethod.CreditCard,
        creditCardId: id,
      }),
    );
    expect(bought).toMatchObject({
      paymentMethod: 'credit_card',
      creditCard: { id, name: 'Visa Oro', lastFourDigits: '4321' },
    });
    const cash = dataOf<TransactionResponseDto>(
      await call('post', path, expense),
    );
    expect(cash).toMatchObject({ paymentMethod: 'cash', creditCard: null });

    const listed = async (query: string) =>
      dataOf<TransactionResponseDto[]>(await call('get', path + query)).map(
        (transaction) => transaction.id,
      );
    expect(await listed('?paymentMethod=cash')).toEqual([cash.id]);
    expect(await listed('?paymentMethod=credit_card')).toEqual([bought.id]);
    expect(await listed(`?creditCardId=${id}`)).toEqual([bought.id]);

    const change = (item: { id: string }, body: object) =>
      call('patch', `${path}/${item.id}`, body);
    expect(
      dataOf(await change(bought, { paymentMethod: 'cash' })),
    ).toMatchObject({ creditCard: null });
    expect(dataOf(await change(cash, { creditCardId: id }))).toMatchObject({
      paymentMethod: 'credit_card',
    });
    // Another field leaves the card as it is.
    expect(dataOf(await change(cash, { amount: '6' }))).toMatchObject({
      paymentMethod: 'credit_card',
    });
  });

  describe('in the balance', () => {
    const summary = async (month: string) => {
      const { expense, loansOut, balance } = await monthTotals(
        app,
        ana.id,
        month,
      );
      return { expense, loansOut, balance };
    };

    it('takes from a payment only what is not a recorded expense', async () => {
      const { id } = await cards.create(ana.id, {
        ...VISA,
        initialBalance: '500',
      });
      const other = await cards.create(ana.id, VISA);
      await record(other.id, '1000', '2026-01-01');
      await record(id, '80', '2026-01-10');
      await pay(id, '100', '2026-01-25');
      // Of 100, 80 were already an expense.
      expect(await summary('2026-01')).toEqual({
        expense: '1080.00',
        loansOut: '20.00',
        balance: '-1100.00',
      });

      // The old debt paid before doesn't cover a later purchase.
      await record(id, '50', '2026-02-01');
      await pay(id, '30', '2026-02-02');
      expect(await summary('2026-02')).toEqual({
        expense: '50.00',
        loansOut: '0.00',
        balance: '-1150.00',
      });
      await pay(id, '30', '2026-02-02');
      expect(await summary('2026-02')).toMatchObject({ loansOut: '10.00' });
    });

    it('counts an expense of the same day first, and never a refund', async () => {
      const { id } = await cards.create(ana.id, VISA);
      await pay(id, '40', '2026-01-10');
      await record(id, '40', '2026-01-10');
      expect(await summary('2026-01')).toMatchObject({ loansOut: '0.00' });

      await record(id, '15', '2026-01-11', TransactionType.Income);
      expect(await summary('2026-01')).toEqual({
        expense: '40.00',
        loansOut: '0.00',
        balance: '-25.00',
      });
      await pay(id, '5', '2026-01-12');
      expect(await summary('2026-01')).toMatchObject({ loansOut: '5.00' });
    });
  });

  it('subtracts each dollar once when the payment comes first', async () => {
    const { id } = await cards.create(ana.id, VISA);
    await pay(id, '100', '2026-01-10');
    await record(id, '60', '2026-02-01');
    expect(await monthTotals(app, ana.id, '2026-02')).toMatchObject({
      previousBalance: '-100.00',
      expense: '60.00',
      loansIn: '60.00',
      loansOut: '0.00',
      balance: '-100.00',
    });
    await record(id, '70', '2026-02-02');
    await pay(id, '30', '2026-02-03');
    // All that was paid, and all that was bought.
    expect(await monthTotals(app, ana.id, '2026-02')).toMatchObject({
      balance: '-130.00',
    });
  });

  it('receives cashback, points and miles, and pays with them', async () => {
    const { id } = await cards.create(ana.id, VISA);
    const path = '/api/v1/transactions';
    const base = { date: '2026-02-05', creditCardId: id };
    const cashback = { ...base, paymentMethod: PaymentMethod.Cashback };
    const received = await call('post', path, {
      ...cashback,
      type: 'income',
      amount: '12.5',
    });
    expect(received.status).toBe(201);
    const income = dataOf<TransactionResponseDto>(received);
    expect(income).toMatchObject({
      type: 'income',
      amount: '12.50',
      paymentMethod: 'cashback',
      creditCard: { id },
    });
    const spent = await call('post', path, {
      ...cashback,
      type: 'expense',
      amount: '10',
    });
    expect(spent.status).toBe(201);
    const expense = dataOf<TransactionResponseDto>(spent);
    const points = { ...base, paymentMethod: PaymentMethod.Points };
    await transactions.create(ana.id, {
      ...points,
      type: TransactionType.Income,
      points: '900',
    });
    const paid = await call('post', path, {
      ...points,
      type: 'expense',
      amount: '25',
      points: '300',
    });
    expect(paid.status).toBe(201);
    const withPoints = dataOf<TransactionResponseDto>(paid);
    expect(withPoints).toMatchObject({ amount: '25.00', points: '300.00' });

    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      balance: '0.00',
      rewards: { cashback: '2.50', points: '600.00', miles: '0.00' },
    });
    // The points aren't dollars.
    expect(await monthTotals(app, ana.id, '2026-02')).toMatchObject({
      income: '12.50',
      expense: '10.00',
      loansIn: '0.00',
      loansOut: '0.00',
      balance: '2.50',
      expensesByCategory: [{ category: null, total: '10.00' }],
    });
    expect(await monthTotals(app, ana.id, '2026-03')).toMatchObject({
      previousBalance: '2.50',
    });
    const listed = await call('get', `${path}?paymentMethod=points`);
    expect(dataOf<unknown[]>(listed)).toHaveLength(2);

    const exceeded = { body: { error: { code: 'REWARDS_EXCEEDED' } } };
    const change = (item: { id: string }, body: object) =>
      call('patch', `${path}/${item.id}`, body);
    expect(await change(expense, { amount: '12.51' })).toMatchObject(exceeded);
    expect(
      await change(income, { paymentMethod: 'miles', points: '5' }),
    ).toMatchObject(exceeded);
    expect(await call('delete', `${path}/${income.id}`)).toMatchObject(
      exceeded,
    );
    // Without points, it's money again.
    const money = await transactions.update(ana.id, withPoints.id, {
      paymentMethod: PaymentMethod.Cash,
    });
    expect(money).toMatchObject({ points: null, creditCardId: null });
    // Nothing changed.
    expect(dataOf(await send('get', `/${id}`)).rewards.cashback).toBe('2.50');
    expect((await change(expense, { paymentMethod: 'cash' })).status).toBe(200);
    expect((await call('delete', `${path}/${income.id}`)).status).toBe(200);
  });

  it('pays the card with its own cashback', async () => {
    const { id } = await cards.create(ana.id, VISA);
    const date = '2026-02-05';
    const income = await transactions.create(ana.id, {
      type: TransactionType.Income,
      amount: '30',
      date,
      paymentMethod: PaymentMethod.Cashback,
      creditCardId: id,
    });
    await record(id, '20', date);
    const payWith = (amount?: string) =>
      send('post', `/${id}/payments`, {
        type: amount ? Other : Total,
        paymentMethod: 'cashback',
        amount,
        date,
      });
    const paid = await payWith();
    expect(paid.status).toBe(201);
    const payment = dataOf<CardPaymentResponseDto>(paid);
    expect(payment).toMatchObject({
      paymentMethod: 'cashback',
      amount: '20.00',
    });
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      balance: '0.00',
      rewards: { cashback: '10.00' },
    });
    // 30 received and 20 spent, once.
    const summary = () => monthTotals(app, ana.id, '2026-02');
    expect(await summary()).toMatchObject({
      loansOut: '0.00',
      balance: '10.00',
    });
    const exceeded = { body: { error: { code: 'REWARDS_EXCEEDED' } } };
    expect(await payWith('10.01')).toMatchObject(exceeded);
    const path = `/api/v1/transactions/${income.id}`;
    expect(await call('delete', path)).toMatchObject(exceeded);

    // The rest pays something that isn't a recorded expense.
    expect((await payWith('10')).status).toBe(201);
    expect(await summary()).toMatchObject({
      loansOut: '10.00',
      balance: '0.00',
    });
    await cards.deletePayment(ana.id, id, payment.id);
    expect(dataOf(await send('get', `/${id}`)).rewards.cashback).toBe('20.00');
  });

  it('does not spend the same rewards twice at once', async () => {
    const { id } = await cards.create(ana.id, VISA);
    const add = (type: TransactionType) =>
      transactions.create(ana.id, {
        type,
        points: '10',
        date: '2026-02-05',
        paymentMethod: PaymentMethod.Miles,
        creditCardId: id,
      });
    await add(TransactionType.Income);
    const results = await Promise.allSettled([
      add(TransactionType.Expense),
      add(TransactionType.Expense),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  it("hides and protects someone else's card", async () => {
    const { id } = await cards.create(ana.id, VISA);
    const payment = await pay(id, '5', '2026-02-10');
    const date = '2026-02-10';
    const answers = [
      await send('get', `/${id}`, undefined, luisToken),
      await send('patch', `/${id}`, { name: 'x' }, luisToken),
      await send('get', `/${id}/payments`, undefined, luisToken),
      await send('post', `/${id}/payments`, { type: Total, date }, luisToken),
      await send(
        'delete',
        `/${id}/payments/${payment.id}`,
        undefined,
        luisToken,
      ),
      await send('delete', `/${id}`, undefined, luisToken),
    ];
    expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(404));
    expect(
      dataOf<unknown[]>(await send('get', '', undefined, luisToken)),
    ).toEqual([]);
    const bought = await call(
      'post',
      '/api/v1/transactions',
      { type: 'expense', amount: '5', date, creditCardId: id },
      luisToken,
    );
    expect(bought.body).toMatchObject({
      error: { code: 'CREDIT_CARD_NOT_FOUND' },
    });
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const { id } = await cards.create(ana.id, VISA);
    const old = await cards.create(ana.id, VISA);
    const date = '2026-02-10';
    const payment = await pay(old.id, '5', date);
    const bought = await cards.create(ana.id, VISA);
    await record(bought.id, '5', date);
    await makeOld('credit_card_payments');
    await makeOld('transactions');
    const earned = await transactions.create(ana.id, {
      type: TransactionType.Income,
      points: '1',
      date,
      paymentMethod: PaymentMethod.Miles,
      creditCardId: id,
    });
    const transaction = { type: 'expense', amount: '5', date };
    const path = '/api/v1/transactions';

    const answers = [
      [
        '',
        'post',
        'VALIDATION_ERROR',
        await send('post', '', { ...VISA, creditLimit: 5, date: 'x' }),
      ],
      [
        '',
        'post',
        'BANK_NOT_FOUND',
        await send('post', '', { ...VISA, bankId: 'x' }),
      ],
      [
        '',
        'post',
        'INVALID_CARD_INSURANCE',
        await send('post', '', {
          ...VISA,
          insuranceFrequency: InsuranceFrequency.Yearly,
        }),
      ],
      [
        '',
        'post',
        'INVALID_OVERDRAFT',
        await send('post', '', {
          ...VISA,
          overdraftRate: '5',
          overdraftAmount: '5',
        }),
      ],
      [
        '/{id}',
        'patch',
        'INVALID_CARD_INSURANCE',
        await send('patch', `/${id}`, { insuranceAmount: '5' }),
      ],
      ['/{id}', 'get', 'NOT_FOUND', await send('get', '/not-a-uuid')],
      ['/{id}', 'delete', 'RECORD_LOCKED', await send('delete', `/${old.id}`)],
      [
        '/{id}',
        'delete',
        'RECORD_LOCKED',
        await send('delete', `/${bought.id}`),
      ],
      [
        '/{id}/payments',
        'post',
        'VALIDATION_ERROR',
        await send('post', `/${id}/payments`, {
          type: Other,
          amount: 5,
          date: 'x',
        }),
      ],
      [
        '/{id}/payments',
        'post',
        'PAYMENT_AMOUNT_REQUIRED',
        await send('post', `/${id}/payments`, { type: Minimum, date }),
      ],
      [
        '/{id}/payments',
        'post',
        'NOTHING_TO_PAY',
        await send('post', `/${id}/payments`, { type: Total, date }),
      ],
      [
        '/{id}/payments',
        'post',
        'REWARDS_EXCEEDED',
        await send('post', `/${id}/payments`, {
          type: Other,
          amount: '5',
          paymentMethod: 'cashback',
          date,
        }),
      ],
      [
        '/{id}/payments/{paymentId}',
        'delete',
        'RECORD_LOCKED',
        await send('delete', `/${old.id}/payments/${payment.id}`),
      ],
      [
        '/{id}/payments/{paymentId}',
        'delete',
        'NOT_FOUND',
        await send('delete', `/${id}/payments/${UNKNOWN}`),
      ],
      [
        path,
        'post',
        'INVALID_PAYMENT_METHOD',
        await call('post', path, {
          ...transaction,
          paymentMethod: 'credit_card',
        }),
      ],
      [
        path,
        'post',
        'INVALID_PAYMENT_METHOD',
        await call('post', path, {
          ...transaction,
          paymentMethod: 'cash',
          creditCardId: id,
        }),
      ],
      [
        path,
        'post',
        'CREDIT_CARD_NOT_FOUND',
        await call('post', path, { ...transaction, creditCardId: UNKNOWN }),
      ],
      [
        path,
        'post',
        'REWARDS_EXCEEDED',
        await call('post', path, {
          ...transaction,
          paymentMethod: 'points',
          points: '5',
          creditCardId: id,
        }),
      ],
      // It's always needed to say how many.
      [
        path,
        'post',
        'INVALID_POINTS',
        await call('post', path, {
          ...transaction,
          paymentMethod: 'miles',
          creditCardId: id,
        }),
      ],
      [
        `${path}/{id}`,
        'patch',
        'AMOUNT_REQUIRED',
        await call('patch', `${path}/${earned.id}`, { paymentMethod: 'cash' }),
      ],
    ] as const;

    for (const [route, method, code, response] of answers) {
      expect(response.body).toMatchObject({ error: { code } });
      const key = route.startsWith('/api') ? route : PATH + route;
      const documented = paths[key]?.[method]?.responses[response.status];
      expect(documented, `${key} ${code}`).toHaveProperty(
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
