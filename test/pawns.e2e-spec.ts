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
import { PawnPaymentResponseDto } from '../src/pawns/dto/pawn-payment-response.dto.js';
import { PawnResponseDto } from '../src/pawns/dto/pawn-response.dto.js';
import { PawnPayment } from '../src/pawns/pawn-payment.entity.js';
import { PawnsService } from '../src/pawns/pawns.service.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/pawns';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const LAPTOP = {
  item: 'Laptop Dell',
  amount: '200',
  interestRate: '10',
  date: '2026-01-10',
  dueDate: '2026-03-10',
};

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = PawnResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Pawns (e2e)', () => {
  let app: INestApplication<App>;
  let service: PawnsService;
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

  const add = async (change: object = {}): Promise<string> =>
    (await service.create(ana.id, { ...LAPTOP, ...change })).pawn.id;
  const setToday = (day: string) => vi.setSystemTime(`${day}T12:00:00Z`);
  /** With a new token, because they last 15 minutes. */
  const comeBackOn = async (day: string) => {
    setToday(day);
    anaToken = (await app.get(TokenService).issue(ana.id)).accessToken;
  };
  const incomes = async () =>
    (await transactions.list(ana.id, { limit: 20 })).items;
  /** income, loansIn, loansOut and balance. */
  const totals = async (month: string) => {
    const summary = await monthTotals(app, ana.id, month);
    const { income, loansIn, loansOut, balance } = summary;
    return [income, loansIn, loansOut, balance];
  };
  const closeLongAgo = () =>
    app
      .get(DataSource)
      .query(`UPDATE "pawns" SET "closed_at" = now() - INTERVAL '3 months'`);

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setToday('2026-02-15');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    service = app.get(PawnsService);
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

  it('records, reads, corrects, pays and deletes one', async () => {
    const created = await send('post', '', LAPTOP);
    expect(created.status).toBe(201);
    const pawn = dataOf(created);
    // The exact body: no owner.
    expect(pawn).toEqual({
      id: expect.any(String) as string,
      item: 'Laptop Dell',
      pawnShop: null,
      amount: '200.00',
      interestRate: '10.00',
      // The second month already started.
      interestAmount: '40.00',
      paidAmount: '0.00',
      remainingAmount: '240.00',
      remainingPrincipal: '200.00',
      status: 'active',
      date: '2026-01-10',
      dueDate: '2026-03-10',
      closedOn: null,
      affectsBalance: true,
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${pawn.id}`;
    const changes = { pawnShop: 'Centro', dueDate: '2026-04-10' };
    expect(dataOf(await send('patch', path, changes))).toMatchObject(changes);
    const paid = await send('post', `${path}/payments`, {
      amount: '70',
      date: '2026-02-10',
    });
    expect(paid.status).toBe(201);
    const payment = dataOf<PawnPaymentResponseDto>(paid);
    expect(payment).toEqual({
      id: expect.any(String) as string,
      amount: '70.00',
      isRedemption: false,
      date: '2026-02-10',
      description: null,
      savingsAccount: null,
      bankAccount: null,
      attachment: null,
      createdAt: expect.any(String) as string,
    });
    expect(dataOf(await send('get', path))).toMatchObject({
      interestAmount: '35.00',
      paidAmount: '70.00',
      remainingAmount: '165.00',
      remainingPrincipal: '150.00',
    });
    const payments = `${path}/payments`;
    expect(dataOf<object[]>(await send('get', payments))).toEqual([payment]);
    expect((await send('delete', `${payments}/${payment.id}`)).status).toBe(
      200,
    );
    expect(dataOf<object[]>(await send('get', payments))).toEqual([]);
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
  });

  it('lists them by status, each with its own payments', async () => {
    const active = await add();
    const redeemed = await add({ date: '2026-01-11' });
    await service.addPayment(ana.id, active, {
      amount: '20',
      date: '2026-02-01',
    });
    await service.redeem(ana.id, redeemed, { date: '2026-02-01' });

    const list = async (query = '') =>
      dataOf<PawnResponseDto[]>(await send('get', query)).map(
        ({ id, paidAmount }) => [id, paidAmount],
      );
    expect(await list()).toEqual([
      [redeemed, '220.00'],
      [active, '20.00'],
    ]);
    expect(await list('?status=active')).toEqual([[active, '20.00']]);
    expect(await list('?status=forfeited')).toEqual([]);
  });

  it('stops counting once redeemed, and counts again if reopened', async () => {
    const id = await add();
    await service.addPayment(ana.id, id, { amount: '20', date: '2026-02-01' });
    expect(await totals('2026-01')).toEqual([
      '0.00',
      '200.00',
      '0.00',
      '200.00',
    ]);
    expect(await totals('2026-02')).toEqual([
      '0.00',
      '0.00',
      '20.00',
      '180.00',
    ]);

    const redeemed = await send('post', `/${id}/redeem`, {
      date: '2026-02-15',
      amount: '225',
    });
    expect(redeemed.status).toBe(200);
    expect(dataOf(redeemed)).toMatchObject({
      status: 'redeemed',
      closedOn: '2026-02-15',
      interestAmount: '45.00',
      paidAmount: '245.00',
      remainingAmount: '0.00',
    });
    for (const month of ['2026-01', '2026-02']) {
      expect(await totals(month)).toEqual(['0.00', '0.00', '0.00', '0.00']);
    }

    // No body: it keeps the due date.
    const reopened = await send('post', `/${id}/reopen`);
    expect(dataOf(reopened)).toMatchObject({
      status: 'active',
      closedOn: null,
      dueDate: '2026-03-10',
      paidAmount: '20.00',
    });
    expect((await totals('2026-02'))[3]).toBe('180.00');
  });

  it('is an income of the month in which it is given up, only once', async () => {
    const id = await add();
    await service.addPayment(ana.id, id, { amount: '20', date: '2026-01-20' });

    const lost = await send('post', `/${id}/forfeit`, { date: '2026-02-15' });
    expect(lost.status).toBe(200);
    expect(dataOf(lost)).toMatchObject({
      status: 'forfeited',
      closedOn: '2026-02-15',
      remainingAmount: '0.00',
    });
    expect(await totals('2026-01')).toEqual([
      '0.00',
      '0.00',
      '20.00',
      '-20.00',
    ]);
    expect(await totals('2026-02')).toEqual([
      '200.00',
      '0.00',
      '0.00',
      '180.00',
    ]);

    const [income] = await incomes();
    expect(income).toMatchObject({
      type: 'income',
      amount: '200.00',
      date: '2026-02-15',
      pawnId: id,
      description: 'Empeño no recuperado: Laptop Dell',
    });
    const path = `/api/v1/transactions/${income?.id ?? ''}`;
    const renamed = await call('patch', path, { description: 'Laptop' });
    expect(dataOf<TransactionResponseDto>(renamed)).toMatchObject({
      pawnId: id,
      description: 'Laptop',
    });
    for (const answer of [
      await call('patch', path, { amount: '1' }),
      await call('delete', path),
    ]) {
      expect(answer).toMatchObject({
        status: 409,
        body: { error: { code: 'PAWN_INCOME' } },
      });
    }

    await send('post', `/${id}/reopen`);
    expect(await incomes()).toEqual([]);
    expect((await totals('2026-02'))[3]).toBe('180.00');
  });

  it('is given up by itself once the due date has passed', async () => {
    const id = await add();
    setToday('2026-03-10');
    expect(await incomes()).toEqual([]);

    await comeBackOn('2026-03-11');
    // Several readings at once give it up only once.
    await Promise.all(Array.from({ length: 5 }, () => totals('2026-03')));
    expect(await totals('2026-01')).toEqual(['0.00', '0.00', '0.00', '0.00']);
    expect(await totals('2026-03')).toEqual([
      '200.00',
      '0.00',
      '0.00',
      '200.00',
    ]);
    expect(await incomes()).toMatchObject([{ date: '2026-03-10', pawnId: id }]);
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      status: 'forfeited',
      closedOn: '2026-03-10',
    });
  });

  it('can be put right when it was paid on time but recorded late', async () => {
    const redeemed = await add();
    const renewed = await add();
    await comeBackOn('2026-03-20');
    expect(await incomes()).toHaveLength(2);

    const late = await send('post', `/${redeemed}/redeem`, {
      date: '2026-03-09',
    });
    expect(dataOf(late)).toMatchObject({
      status: 'redeemed',
      paidAmount: '240.00',
    });

    const payment = { amount: '40', date: '2026-03-09' };
    await send('post', `/${renewed}/payments`, payment);
    expect((await send('post', `/${renewed}/reopen`, {})).body).toMatchObject({
      statusCode: 400,
      error: { code: 'DUE_DATE_PASSED' },
    });
    const body = { dueDate: '2026-04-10' };
    expect(
      dataOf(await send('post', `/${renewed}/reopen`, body)),
    ).toMatchObject({ status: 'active', ...body, paidAmount: '40.00' });
    expect(await incomes()).toEqual([]);
  });

  it('changes only what is sent', async () => {
    const id = await add();
    const before = dataOf(await send('get', `/${id}`));
    expect(dataOf(await send('patch', `/${id}`, {}))).toEqual(before);
    const named = await send('patch', `/${id}`, { item: 'Tablet' });
    expect(dataOf(named)).toMatchObject({
      item: 'Tablet',
      interestRate: '10.00',
    });
    const free = await send('patch', `/${id}`, { interestRate: null });
    expect(dataOf(free)).toMatchObject({
      interestRate: '0.00',
      remainingAmount: '200.00',
    });
  });

  it('keeps the payments and the closing of one that is closed', async () => {
    const closed = { status: 409, body: { error: { code: 'PAWN_CLOSED' } } };
    const id = await add();
    const payments = `/${id}/payments`;
    expect((await send('delete', `${payments}/${UNKNOWN}`)).status).toBe(404);
    const { id: payment } = await service.addPayment(ana.id, id, {
      amount: '20',
      date: '2026-02-01',
    });
    const date = { date: '2026-02-15' };
    await service.redeem(ana.id, id, date);
    expect(await send('delete', `${payments}/${payment}`)).toMatchObject(
      closed,
    );

    const lost = await add();
    await service.forfeit(ana.id, lost, date);
    expect(await send('post', `/${lost}/forfeit`, date)).toMatchObject(closed);
  });

  it('owes nothing if the stored payments cover it', async () => {
    const id = await add();
    await app.get(DataSource).getRepository(PawnPayment).insert({
      id: UNKNOWN,
      pawnId: id,
      amount: '5000',
      date: '2026-02-01',
    });
    expect(dataOf(await send('get', `/${id}`)).remainingAmount).toBe('0.00');
    const redeemed = await send('post', `/${id}/redeem`, {
      date: '2026-02-15',
    });
    expect(redeemed).toMatchObject({
      status: 400,
      body: { error: { code: 'PAYMENT_COVERS_PAWN' } },
    });
  });

  it('never counts with affectsBalance: false', async () => {
    const id = await add({ affectsBalance: false });
    await service.addPayment(ana.id, id, { amount: '20', date: '2026-01-20' });
    await service.forfeit(ana.id, id, { date: '2026-02-15' });
    expect(await incomes()).toEqual([]);
    expect(await totals('2026-02')).toEqual(['0.00', '0.00', '0.00', '0.00']);
  });

  it('locks it 3 months after it was closed', async () => {
    const id = await add();
    await service.forfeit(ana.id, id, { date: '2026-02-15' });
    await closeLongAgo();
    for (const answer of [
      await send('patch', `/${id}`, { item: 'x' }),
      await send('delete', `/${id}`),
      await send('post', `/${id}/reopen`, {}),
      await send('post', `/${id}/redeem`, { date: '2026-02-15' }),
      await send('post', `/${id}/payments`, {
        amount: '1',
        date: '2026-02-01',
      }),
    ]) {
      expect(answer).toMatchObject({
        status: 409,
        body: { error: { code: 'RECORD_LOCKED' } },
      });
    }
    expect((await send('get', `/${id}`)).status).toBe(200);
  });

  it('rejects what makes no sense, with the documented errors', async () => {
    const active = await add();
    const redeemed = await add();
    await service.addPayment(ana.id, active, {
      amount: '20',
      date: '2026-02-01',
    });
    await service.redeem(ana.id, redeemed, { date: '2026-02-01' });
    const pay = (id: string, amount: string, date: string) =>
      send('post', `/${id}/payments`, { amount, date });

    const answers: [string, Method, string, Response][] = [
      [
        '',
        'post',
        'INVALID_DUE_DATE',
        await send('post', '', { ...LAPTOP, dueDate: '2026-01-09' }),
      ],
      [
        '/{id}',
        'patch',
        'INVALID_PAWN_PAYMENT_DATE',
        await send('patch', `/${active}`, { date: '2026-02-02' }),
      ],
      [
        '/{id}',
        'patch',
        'PAYMENT_COVERS_PAWN',
        await send('patch', `/${active}`, { amount: '10' }),
      ],
      [
        '/{id}',
        'patch',
        'PAWN_CLOSED',
        await send('patch', `/${redeemed}`, { amount: '10' }),
      ],
      [
        '/{id}/payments',
        'post',
        'PAYMENT_COVERS_PAWN',
        await pay(active, '220', '2026-02-15'),
      ],
      [
        '/{id}/payments',
        'post',
        'INVALID_PAWN_PAYMENT_DATE',
        await pay(active, '1', '2026-03-11'),
      ],
      [
        '/{id}/payments',
        'post',
        'PAWN_CLOSED',
        await pay(redeemed, '1', '2026-01-15'),
      ],
      [
        '/{id}/redeem',
        'post',
        'INVALID_CLOSING_DATE',
        await send('post', `/${active}/redeem`, { date: '2026-01-31' }),
      ],
      [
        '/{id}/redeem',
        'post',
        'PAWN_CLOSED',
        await send('post', `/${redeemed}/redeem`, { date: '2026-02-01' }),
      ],
      [
        '/{id}/forfeit',
        'post',
        'INVALID_CLOSING_DATE',
        await send('post', `/${active}/forfeit`, { date: '2026-03-11' }),
      ],
      [
        '/{id}/reopen',
        'post',
        'PAWN_NOT_CLOSED',
        await send('post', `/${active}/reopen`, {}),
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
    expect((await service.get(ana.id, active)).payments).toHaveLength(1);
  });

  it("hides and protects someone else's", async () => {
    const id = await add();
    const payment = await service.addPayment(ana.id, id, {
      amount: '20',
      date: '2026-02-01',
    });
    for (const pawn of [id, UNKNOWN, 'x']) {
      const token = pawn === id ? luisToken : anaToken;
      const date = { date: '2026-02-15' };
      const answers = [
        await send('get', `/${pawn}`, undefined, token),
        await send('patch', `/${pawn}`, { item: 'x' }, token),
        await send('delete', `/${pawn}`, undefined, token),
        await send('post', `/${pawn}/redeem`, date, token),
        await send('post', `/${pawn}/forfeit`, date, token),
        await send('post', `/${pawn}/reopen`, {}, token),
        await send('get', `/${pawn}/payments`, undefined, token),
        await send(
          'post',
          `/${pawn}/payments`,
          { ...date, amount: '1' },
          token,
        ),
        await send(
          'delete',
          `/${pawn}/payments/${payment.id}`,
          undefined,
          token,
        ),
      ];
      expect(answers.map(({ status }) => status)).toEqual(Array(9).fill(404));
    }
    expect(
      dataOf<object[]>(await send('get', '', undefined, luisToken)),
    ).toEqual([]);
    expect((await service.get(ana.id, id)).payments).toHaveLength(1);
  });
});
