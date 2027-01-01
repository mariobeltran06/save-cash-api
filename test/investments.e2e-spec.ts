import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankAccountsService } from '../src/bank-accounts/bank-accounts.service.js';
import {
  ErrorEnvelope,
  SuccessEnvelope,
} from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { CreateInvestmentDto } from '../src/investments/dto/create-investment.dto.js';
import { InvestmentMovementResponseDto } from '../src/investments/dto/investment-movement-response.dto.js';
import { InvestmentResponseDto } from '../src/investments/dto/investment-response.dto.js';
import { InvestmentsService } from '../src/investments/investments.service.js';
import { AccountType } from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const INVESTMENT = {
  name: 'Fondo de inversión',
  amount: '1000',
  date: '2026-01-10',
};

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = InvestmentResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};
const errorOf = ({ status, body }: Response) => [
  status,
  (body as ErrorEnvelope).error.code,
];

describe('Investments (e2e)', () => {
  let app: INestApplication<App>;
  let investments: InvestmentsService;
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
      [method](`/api/v1/investments${path}`)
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
    change: Partial<CreateInvestmentDto> = {},
  ): Promise<string> =>
    (await investments.create(ana.id, { ...INVESTMENT, ...change })).id;
  const age = (table: 'investments' | 'investment_movements', id: string) =>
    app
      .get(DataSource)
      .query(
        `UPDATE "${table}" SET "created_at" = now() - INTERVAL '3 months 1 day' WHERE "id" = $1`,
        [id],
      );
  /** What the month puts aside, gets back and has left. */
  const monthOf = async (month: string) => {
    const { savingsDeposits, savingsWithdrawals, balance } = await monthTotals(
      app,
      ana.id,
      month,
    );
    return [savingsDeposits, savingsWithdrawals, balance];
  };
  const openSavings = async (initialBalance: string, name = 'Ahorro') => {
    const { id } = await app.get(SavingsService).create(ana.id, {
      bankId: 'banco-agricola',
      name,
      initialBalance,
      date: '2026-01-01',
    });
    return id;
  };
  const savedIn = async (id: string) => {
    const savings = app.get(SavingsService);
    const account = await savings.get(ana.id, id);
    return (await savings.sumsOf([account], '2026-07-10')).get(id)?.balance;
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
    investments = app.get(InvestmentsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('adds money, and works out the gain of each withdrawal', async () => {
    const created = await send('post', '', INVESTMENT);
    expect(created.status).toBe(201);
    expect(dataOf(created)).toMatchObject({
      name: 'Fondo de inversión',
      status: 'active',
      initialAmount: '1000.00',
      invested: '1000.00',
      realizedGain: null,
    });
    const { id } = dataOf(created);

    const more = await send('post', `/${id}/contributions`, {
      amount: '500',
      date: '2026-03-10',
    });
    expect(more.status).toBe(201);
    expect(dataOf(more)).toMatchObject({
      type: 'contribution',
      investedAfter: '1500.00',
      result: null,
    });

    const part = await send('post', `/${id}/withdrawals`, {
      totalValue: '1800',
      amount: '600',
      date: '2026-06-10',
    });
    expect(part.status).toBe(201);
    expect(dataOf(part)).toMatchObject({
      amount: '600.00',
      investedAfter: '1000.00',
      result: {
        totalValue: '1800.00',
        invested: '1500.00',
        gain: '300.00',
        gainPercentage: '20.00',
        withdrawnPrincipal: '500.00',
        withdrawnGain: '100.00',
        remainingValue: '1200.00',
      },
    });

    const rest = await send('post', `/${id}/withdrawals`, {
      totalValue: '1100',
      date: '2026-07-10',
    });
    expect(dataOf<InvestmentMovementResponseDto>(rest).result).toMatchObject({
      gain: '100.00',
      gainPercentage: '10.00',
    });
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      status: 'closed',
      closedDate: '2026-07-10',
      contributed: '1500.00',
      invested: '0.00',
      withdrawn: '1700.00',
      realizedGain: '200.00',
      realizedGainPercentage: '13.33',
    });

    expect(await monthOf('2026-01')).toEqual(['1000.00', '0.00', '-1000.00']);
    expect(await monthOf('2026-03')).toEqual(['500.00', '0.00', '-1500.00']);
    expect(await monthOf('2026-06')).toEqual(['0.00', '600.00', '-900.00']);
    expect(await monthOf('2026-07')).toEqual(['0.00', '1100.00', '200.00']);

    const page = await send('get', `/${id}/movements?type=withdrawal&limit=1`);
    expect(page.body).toMatchObject({
      data: [{ amount: '1100.00', result: { gain: '100.00' } }],
      meta: { hasMore: true },
    });
  });

  it('filters by status', async () => {
    const open = await add();
    const closed = await add();
    await investments.withdraw(ana.id, closed, {
      totalValue: '0',
      date: '2026-07-01',
    });
    const idsOf = async (status: string) =>
      dataOf<InvestmentResponseDto[]>(
        await send('get', `?status=${status}`),
      ).map(({ id }) => id);
    expect(await idsOf('active')).toEqual([open]);
    expect(await idsOf('closed')).toEqual([closed]);
    expect(dataOf(await send('get', `/${closed}`))).toMatchObject({
      realizedGain: '-1000.00',
      realizedGainPercentage: '-100.00',
    });
  });

  it('rejects what does not make sense', async () => {
    const id = await add();
    const withdraw = async (body: object) =>
      errorOf(
        await send('post', `/${id}/withdrawals`, {
          totalValue: '1200',
          date: '2026-06-10',
          ...body,
        }),
      );
    expect(await withdraw({ amount: '1200.01' })).toEqual([
      400,
      'WITHDRAWAL_EXCEEDS_VALUE',
    ]);
    expect(await withdraw({ totalValue: null })).toEqual([
      400,
      'VALIDATION_ERROR',
    ]);
    expect(await withdraw({ date: '2026-07-11' })).toEqual([
      400,
      'INVALID_INVESTMENT_DATE',
    ]);
    expect(await withdraw({ date: '2026-01-09' })).toEqual([
      400,
      'INVALID_INVESTMENT_DATE',
    ]);

    await investments.withdraw(ana.id, id, {
      totalValue: '1200',
      date: '2026-06-10',
    });
    const contribute = (date: string) =>
      send('post', `/${id}/contributions`, { amount: '200', date });
    expect(errorOf(await contribute('2026-06-11'))).toEqual([
      409,
      'INVESTMENT_CLOSED',
    ]);
    // One that was forgotten changes the gain of the withdrawal.
    expect((await contribute('2026-05-01')).status).toBe(201);
    expect(dataOf(await send('get', `/${id}`)).realizedGain).toBe('0.00');
    expect(
      errorOf(await send('patch', `/${id}`, { date: '2026-05-02' })),
    ).toEqual([400, 'INVALID_INVESTMENT_DATE']);
  });

  it('moves the money from and to the accounts, and says of what it is', async () => {
    const from = await openSavings('1000');
    const to = await openSavings('0', 'Destino');
    const id = await add({ savingsAccountId: from });
    expect(await savedIn(from)).toBe('0.00');
    expect(await monthOf('2026-01')).toEqual(['1000.00', '1000.00', '0.00']);

    const taken = await send('post', `/${id}/withdrawals`, {
      totalValue: '1200',
      date: '2026-06-10',
      savingsAccountId: to,
    });
    const movement = dataOf<InvestmentMovementResponseDto>(taken);
    expect(movement.savingsAccount).toEqual({ id: to, name: 'Destino' });
    expect(await savedIn(to)).toBe('1200.00');
    expect(await monthOf('2026-06')).toEqual(['1200.00', '1200.00', '0.00']);

    const inAccount = await request(app.getHttpServer())
      .get(`/api/v1/savings-accounts/${to}/movements`)
      .set('Authorization', `Bearer ${anaToken}`);
    expect(inAccount.body).toMatchObject({
      data: [
        {
          type: 'deposit',
          amount: '1200.00',
          paidFor: 'investment',
          investment: { id, name: 'Fondo de inversión' },
        },
      ],
    });

    // The opening changes with the investment, and so does its account.
    expect(errorOf(await send('patch', `/${id}`, { amount: '1001' }))).toEqual([
      400,
      'INSUFFICIENT_SAVINGS',
    ]);
    await send('patch', `/${id}`, { amount: '900' });
    expect(await savedIn(from)).toBe('100.00');

    const spend = await app.get(SavingsService).addMovement(ana.id, to, {
      type: 'withdrawal' as never,
      amount: '1',
      date: '2026-06-11',
    });
    const path = `/${id}/movements/${movement.id}`;
    expect(errorOf(await send('delete', path))).toEqual([
      400,
      'INSUFFICIENT_SAVINGS',
    ]);
    expect(errorOf(await send('delete', `/${id}`))).toEqual([
      400,
      'INSUFFICIENT_SAVINGS',
    ]);
    await app.get(SavingsService).deleteMovement(ana.id, to, spend.id);
    expect((await send('delete', path)).status).toBe(200);
    expect(await savedIn(to)).toBe('0.00');
    expect(dataOf(await send('get', `/${id}`)).status).toBe('active');
    expect((await send('delete', `/${id}`)).status).toBe(200);
    expect(await savedIn(from)).toBe('1000.00');
  });

  it('adds to one from an account, and leaves it as it was with no changes', async () => {
    const savingsAccountId = await openSavings('1000');
    const id = await add();
    const contribution = { amount: '300', date: '2026-02-10' };
    const path = `/${id}/contributions`;
    const added = await send('post', path, {
      ...contribution,
      savingsAccountId,
    });
    expect(added.status).toBe(201);
    expect(await savedIn(savingsAccountId)).toBe('700.00');

    const before = dataOf(await send('get', `/${id}`));
    expect(dataOf(await send('patch', `/${id}`, {}))).toEqual(before);
    const described = await send('patch', `/${id}`, { description: 'Retiro' });
    expect(dataOf(described).description).toBe('Retiro');
    const unknown = `/${id}/movements/${id}`;
    expect(errorOf(await send('delete', unknown))).toEqual([404, 'NOT_FOUND']);
  });

  it('uses a bank account, which is available money', async () => {
    const { id: bankAccountId } = await app
      .get(BankAccountsService)
      .create(ana.id, {
        type: AccountType.Checking,
        bankId: 'banco-agricola',
        name: 'Planilla',
        initialBalance: '1000',
        date: '2026-01-01',
      });
    const id = await add({ bankAccountId });
    expect(await monthOf('2026-01')).toEqual(['1000.00', '0.00', '0.00']);
    const withdrawal = await investments.withdraw(ana.id, id, {
      totalValue: '1100',
      date: '2026-06-10',
      bankAccountId,
    });
    expect(withdrawal.bankAccount?.id).toBe(bankAccountId);
    expect(await monthOf('2026-06')).toEqual(['0.00', '1100.00', '1100.00']);
  });

  it('does not count the opening of one that the user already had', async () => {
    const id = await add({ isPreexisting: true });
    await investments.contribute(ana.id, id, {
      amount: '50',
      date: '2026-01-20',
    });
    expect(await monthOf('2026-01')).toEqual(['50.00', '0.00', '-50.00']);
    const savingsAccountId = await openSavings('1000');
    expect(
      errorOf(await send('patch', `/${id}`, { savingsAccountId })),
    ).toEqual([400, 'INVALID_INVESTMENT_SOURCE']);
  });

  it('locks the amounts after 3 months, but not the withdrawals', async () => {
    const id = await add();
    const { id: movementId } = await investments.contribute(ana.id, id, {
      amount: '50',
      date: '2026-01-20',
    });
    await age('investments', id);
    await age('investment_movements', movementId);
    const locked = [409, 'RECORD_LOCKED'];
    expect(errorOf(await send('patch', `/${id}`, { amount: '1' }))).toEqual(
      locked,
    );
    expect(errorOf(await send('delete', `/${id}`))).toEqual(locked);
    expect(
      errorOf(await send('delete', `/${id}/movements/${movementId}`)),
    ).toEqual(locked);
    expect(
      dataOf(await send('patch', `/${id}`, { name: 'Acciones' })).name,
    ).toBe('Acciones');
    const withdrawal = await investments.withdraw(ana.id, id, {
      totalValue: '1100',
      date: '2026-07-01',
    });
    expect(withdrawal.result?.gain).toBe('50.00');
  });

  it('does not delete the opening, nor reach the ones of someone else', async () => {
    const id = await add();
    const { items } = await investments.listMovements(ana.id, id, {
      limit: 20,
    });
    const path = `/${id}/movements/${items[0]?.id ?? ''}`;
    expect(errorOf(await send('delete', path))).toEqual([
      409,
      'OPENING_CONTRIBUTION',
    ]);

    const body = { totalValue: '1', amount: '1', date: '2026-07-01' };
    const { totalValue, ...contribution } = body;
    const answers = [
      await send('get', `/${id}`, undefined, luisToken),
      await send('patch', `/${id}`, { name: 'x' }, luisToken),
      await send('delete', `/${id}`, undefined, luisToken),
      await send('get', `/${id}/movements`, undefined, luisToken),
      await send('delete', path, undefined, luisToken),
      await send(
        'post',
        `/${id}/withdrawals`,
        { totalValue, date: body.date },
        luisToken,
      ),
      await send('post', `/${id}/contributions`, contribution, luisToken),
      await send('get', '/x'),
    ];
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
    expect(
      dataOf<unknown[]>(await send('get', '', undefined, luisToken)),
    ).toEqual([]);
  });
});
