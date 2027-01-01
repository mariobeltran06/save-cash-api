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
import { InterestPeriod } from '../src/loans/loan-enums.js';
import { SavingsGoalResponseDto } from '../src/savings/dto/savings-goal-response.dto.js';
import {
  SavingsAccountStatus,
  SavingsGoalStatus,
  SavingsMovementType,
} from '../src/savings/savings-enums.js';
import { SavingsGoalsService } from '../src/savings/savings-goals.service.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { User } from '../src/users/user.entity.js';

const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const { Deposit, Withdrawal, Interest } = SavingsMovementType;

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = SavingsGoalResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};
const errorOf = ({ status, body }: Response) => [
  status,
  (body as ErrorEnvelope).error.code,
];

describe('Savings goals (e2e)', () => {
  let app: INestApplication<App>;
  let savings: SavingsService;
  let goals: SavingsGoalsService;
  let ana: User;
  let anaToken: string;
  let luisToken: string;
  let account: string;

  const send = (
    method: Method,
    path = '',
    body?: object,
    { token = anaToken, id = account } = {},
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](`/api/v1/savings-accounts/${id}/goals${path}`)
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
    name: string,
    amount: string,
    targetDate?: string,
  ): Promise<string> => {
    // The clock is stopped, and the ids of one millisecond have no order.
    vi.advanceTimersByTime(1);
    return (await goals.create(ana.id, account, { name, amount, targetDate }))
      .id;
  };
  const move = (type: SavingsMovementType, amount: string, date: string) =>
    savings.addMovement(ana.id, account, { type, amount, date });
  /** What each goal has, by its name. */
  const saved = async (query = '') =>
    Object.fromEntries(
      dataOf<SavingsGoalResponseDto[]>(await send('get', query)).map(
        ({ name, savedAmount }) => [name, savedAmount],
      ),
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
    savings = app.get(SavingsService);
    goals = app.get(SavingsGoalsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
    account = (
      await savings.create(ana.id, {
        bankId: 'banco-agricola',
        name: 'Emergencias',
        initialBalance: '500',
        date: '2025-06-01',
      })
    ).id;
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('creates a goal with what there would be on its date', async () => {
    // Only the last 3 months say the pace: 300 less 60, and no interest.
    await move(Deposit, '400', '2025-11-15');
    await move(Deposit, '300', '2025-11-16');
    await move(Withdrawal, '60', '2026-02-15');
    await move(Interest, '10', '2026-02-15');
    await move(Deposit, '999', '2026-02-16');

    const created = await send('post', '', {
      name: ' Viaje ',
      amount: '2000',
      targetDate: '2026-08-15',
    });
    expect(created.status).toBe(201);
    const goal = dataOf(created);
    expect(goal).toEqual({
      id: expect.any(String) as string,
      name: 'Viaje',
      amount: '2000.00',
      targetDate: '2026-08-15',
      status: 'active',
      savedAmount: '1150.00',
      remainingAmount: '850.00',
      progress: 57,
      monthlyAmount: '141.67',
      projectedBalance: '1630.00',
      isOnTrack: false,
      completedAt: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    await savings.update(ana.id, account, {
      interestRate: '12',
      interestPeriod: InterestPeriod.Yearly,
    });
    // 1150 × 1.01⁶ + 80 × (1.01⁶ − 1) ÷ 0.01
    expect(dataOf(await send('get', `/${goal.id}`)).projectedBalance).toBe(
      '1712.91',
    );
    const change = { amount: '1000', targetDate: null };
    expect(dataOf(await send('patch', `/${goal.id}`, change))).toMatchObject({
      savedAmount: '1000.00',
      progress: 100,
      targetDate: null,
      monthlyAmount: null,
      projectedBalance: null,
      isOnTrack: null,
    });
    expect((await send('delete', `/${goal.id}`)).status).toBe(200);
    expect((await send('get', `/${goal.id}`)).status).toBe(404);
  });

  it('fills the goals by date, and each dollar only once', async () => {
    await add('Sin fecha', '100');
    await add('Después', '300', '2026-12-01');
    const first = await add('Antes', '350', '2026-06-01');
    expect(await saved()).toEqual({
      Antes: '350.00',
      Después: '150.00',
      'Sin fecha': '0.00',
    });

    // Bought: the money leaves, and the goal stays done.
    await move(Withdrawal, '350', '2026-02-15');
    await goals.update(ana.id, account, first, {
      status: SavingsGoalStatus.Completed,
    });
    expect(await saved('?status=active')).toEqual({
      Después: '150.00',
      'Sin fecha': '0.00',
    });
    expect(await saved('?status=completed')).toEqual({ Antes: '350.00' });
    await goals.update(ana.id, account, first, {
      status: SavingsGoalStatus.Active,
    });
    expect(await saved()).toMatchObject({ Antes: '150.00', Después: '0.00' });
  });

  it('changes nothing with an empty change', async () => {
    const id = await add('Viaje', '600');
    const before = dataOf(await send('get', `/${id}`));
    expect(dataOf(await send('patch', `/${id}`, {}))).toEqual(before);
  });

  it('pages them from the oldest one', async () => {
    for (const name of ['a', 'b', 'c']) await add(name, '10');
    const first = await send('get', '?limit=2');
    expect(dataOf<SavingsGoalResponseDto[]>(first)).toMatchObject([
      { name: 'a' },
      { name: 'b' },
    ]);
    const { meta } = first.body as SuccessEnvelope<unknown>;
    const next = `?limit=2&cursor=${meta?.nextCursor ?? ''}`;
    expect(await saved(next)).toEqual({ c: '10.00' });
  });

  it('locks a goal 3 months after it was completed', async () => {
    const id = await add('Viaje', '600');
    const age = (column: string) =>
      app
        .get(DataSource)
        .query(
          `UPDATE "savings_goals" SET "${column}" = now() - INTERVAL '3 months'`,
        );
    await age('created_at');
    const done = { status: 'completed' };
    expect(dataOf(await send('patch', `/${id}`, done))).toMatchObject({
      status: 'completed',
      progress: 100,
      completedAt: expect.any(String) as string,
    });
    expect((await send('patch', `/${id}`, { name: 'Otro' })).status).toBe(200);

    await age('completed_at');
    const locked = [409, 'RECORD_LOCKED'];
    expect(errorOf(await send('patch', `/${id}`, { name: 'x' }))).toEqual(
      locked,
    );
    expect(errorOf(await send('delete', `/${id}`))).toEqual(locked);
  });

  it('rejects a past date and a closed account', async () => {
    const past = { name: 'Viaje', amount: '5', targetDate: '2026-02-14' };
    const rejected = [400, 'TARGET_DATE_PAST'];
    expect(errorOf(await send('post', '', past))).toEqual(rejected);
    const id = await add('Viaje', '5', '2026-02-15');
    vi.setSystemTime('2026-02-16T12:00:00Z');
    // The same date as before isn't a change.
    const same = { amount: '6', targetDate: '2026-02-15' };
    const overdue = await goals.update(ana.id, account, id, same);
    expect(overdue.amount).toBe('6.00');
    await expect(
      goals.update(ana.id, account, id, { targetDate: '2026-02-14' }),
    ).rejects.toThrow('The target date is in the past');

    await move(Withdrawal, '500', '2026-02-16');
    await savings.update(ana.id, account, {
      status: SavingsAccountStatus.Closed,
    });
    // Back to when the token was good.
    vi.setSystemTime('2026-02-15T12:00:00Z');
    const goal = { name: 'Viaje', amount: '5' };
    expect(errorOf(await send('post', '', goal))).toEqual([
      409,
      'CLOSED_SAVINGS_ACCOUNT',
    ]);
  });

  it("hides and protects someone else's", async () => {
    const id = await add('Viaje', '600');
    const goal = { name: 'x', amount: '5' };
    for (const [method, path, body] of [
      ['post', '', goal],
      ['get', ''],
      ['get', `/${id}`],
      ['patch', `/${id}`, goal],
      ['delete', `/${id}`],
    ] as const) {
      const luis = await send(method, path, body, { token: luisToken });
      expect(luis.status).toBe(404);
      const anonymous = await send(method, path, body, { token: 'x' });
      expect(anonymous.status).toBe(401);
    }
    for (const unknown of [UNKNOWN, 'x']) {
      expect((await send('get', `/${unknown}`)).status).toBe(404);
    }
    // Hers too, but of another account.
    const other = await savings.create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Otra',
      date: '2026-01-05',
    });
    const moved = await send('delete', `/${id}`, undefined, { id: other.id });
    expect(moved.status).toBe(404);
    expect(await saved()).toEqual({ Viaje: '500.00' });
  });
});
