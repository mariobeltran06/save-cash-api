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
import { LoanMovementResponseDto } from '../src/loans/dto/loan-movement-response.dto.js';
import { LoanResponseDto } from '../src/loans/dto/loan-response.dto.js';
import {
  InterestPeriod,
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { LoanMovement } from '../src/loans/loan-movement.entity.js';
import { LoansService } from '../src/loans/loans.service.js';
import { User } from '../src/users/user.entity.js';

const PATH = '/api/v1/loans';
const UNKNOWN = '/019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const ROSA = { firstName: 'Rosa', lastName: 'Pérez' };
const CAR = {
  direction: LoanDirection.Borrowed,
  person: ROSA,
  amount: '500',
  interestRate: '10',
  interestPeriod: InterestPeriod.Monthly,
  installmentAmount: '50',
  frequency: LoanFrequency.Monthly,
  date: '2026-01-10',
  firstPaymentDate: '2026-01-31',
};
const PAYMENT = {
  type: LoanMovementType.Payment,
  amount: '50.1',
  date: '2026-01-31',
};
const ADDITION = { ...PAYMENT, type: LoanMovementType.Addition, amount: '100' };

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = LoanResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error('The response has no data');
  return data;
};

describe('Loans (e2e)', () => {
  let app: INestApplication<App>;
  let service: LoansService;
  let ana: User;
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
    // The interest depends on the day. The first one is charged on 02-10.
    vi.useFakeTimers({
      toFake: ['Date'],
      now: Date.parse('2026-03-01T12:00Z'),
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    service = app.get(LoansService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('records, reads, corrects and deletes a loan', async () => {
    const person = { ...ROSA, firstName: ' Rosa ', relationship: 'Tía' };
    const created = await send('post', '', { ...CAR, person });
    expect(created.status).toBe(201);
    const loan = dataOf(created);
    // The exact body: no owner.
    expect(loan).toEqual({
      id: expect.any(String) as string,
      direction: 'borrowed',
      person: { ...ROSA, relationship: 'Tía' },
      email: null,
      amount: '500.00',
      addedAmount: '0.00',
      interestRate: '10.00',
      interestPeriod: 'monthly',
      interestAmount: '50.00',
      totalAmount: '550.00',
      paidAmount: '0.00',
      remainingAmount: '550.00',
      remainingPrincipal: '500.00',
      remainingInterest: '50.00',
      status: 'pending',
      installmentAmount: '50.00',
      frequency: 'monthly',
      date: '2026-01-10',
      firstPaymentDate: '2026-01-31',
      nextPaymentDate: '2026-01-31',
      affectsBalance: true,
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${loan.id}`;
    const changes = { amount: '600', interestRate: null, frequency: 'weekly' };
    const corrected = dataOf(await send('patch', path, changes));
    expect(corrected).toMatchObject({
      person: { ...ROSA, relationship: 'Tía' },
      totalAmount: '600.00',
      interestRate: '0.00',
      frequency: 'weekly',
    });
    expect(dataOf(await send('patch', path, {}))).toEqual(corrected);

    await service.addMovement(ana.id, loan.id, PAYMENT);
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
    const movements = app.get(DataSource).getRepository(LoanMovement);
    expect(await movements.countBy({ loanId: loan.id })).toBe(0);
  });

  it('needs no interest', async () => {
    const body = { ...CAR, interestRate: undefined };
    expect(dataOf(await send('post', '', body))).toMatchObject({
      interestRate: '0.00',
      totalAmount: '500.00',
    });
  });

  it('grows with more money and shrinks with payments', async () => {
    const { id } = await service.create(ana.id, CAR);
    const movements = `/${id}/movements`;

    const paid = await send('post', movements, PAYMENT);
    expect(paid.status).toBe(201);
    expect(dataOf<LoanMovementResponseDto>(paid)).toEqual({
      id: expect.any(String) as string,
      type: 'payment',
      amount: '50.10',
      principalAmount: '0.00',
      extraAmount: '0.10',
      date: '2026-01-31',
      description: null,
      savingsAccount: null,
      bankAccount: null,
      attachment: null,
      createdAt: expect.any(String) as string,
    });
    const more = { ...ADDITION, date: '2026-02-10' };
    const added = dataOf<LoanMovementResponseDto>(
      await send('post', movements, more),
    );
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      amount: '500.00',
      addedAmount: '100.00',
      // 10 % of the 449.90 that were owed on 02-10.
      interestAmount: '44.99',
      totalAmount: '644.99',
      paidAmount: '50.10',
      remainingAmount: '594.89',
      nextPaymentDate: '2026-02-28',
    });

    const last = { ...PAYMENT, amount: '594.89', date: '2026-03-01' };
    expect((await send('post', movements, last)).status).toBe(201);
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      remainingAmount: '0.00',
      status: 'paid',
      nextPaymentDate: null,
    });
    const listed = async (query = '') =>
      dataOf<LoanMovementResponseDto[]>(
        await send('get', movements + query),
      ).map(({ amount }) => amount);
    expect(await listed()).toEqual(['594.89', '100.00', '50.10']);
    expect(await listed('?type=payment')).toEqual(['594.89', '50.10']);

    // Without that money, more than the total would be paid.
    expect(await send('delete', `${movements}/${added.id}`)).toMatchObject({
      status: 400,
      body: { error: { code: 'LOAN_BELOW_PAID' } },
    });
    const { id: paymentId } = dataOf<LoanMovementResponseDto>(paid);
    expect((await send('delete', `${movements}/${paymentId}`)).status).toBe(
      200,
    );
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      addedAmount: '100.00',
      interestAmount: '50.00',
      remainingAmount: '55.11',
      status: 'pending',
    });
  });

  it('never takes more than what is left, even at the same time', async () => {
    const { id } = await service.create(ana.id, { ...CAR, amount: '100' });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        service.addMovement(ana.id, id, { ...PAYMENT, amount: '40' }),
      ),
    );

    // The interest comes later than these payments.
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      2,
    );
    expect(await service.get(ana.id, id)).toMatchObject({
      paidAmount: '80.00',
    });
    const movements = app.get(DataSource).getRepository(LoanMovement);
    expect(await movements.countBy({ loanId: id })).toBe(2);
  });

  it('works out the whole debt again when a loan is corrected', async () => {
    const { id } = await service.create(ana.id, CAR);
    await service.addMovement(ana.id, id, PAYMENT);
    const yearly = { interestRate: '12', interestPeriod: 'yearly' };
    const corrected = await send('patch', `/${id}`, yearly);
    // 1 % of 449.90.
    expect(dataOf(corrected)).toMatchObject({
      interestPeriod: 'yearly',
      interestAmount: '4.50',
      remainingAmount: '454.40',
    });
    expect(
      await send('patch', `/${id}`, {
        date: '2026-02-01',
        firstPaymentDate: '2026-02-01',
      }),
    ).toMatchObject({
      status: 400,
      body: { error: { code: 'INVALID_MOVEMENT_DATE' } },
    });
  });

  it('filters by who owes and by what is left to pay', async () => {
    const record = (firstName: string, direction: LoanDirection) =>
      service.create(ana.id, {
        ...CAR,
        direction,
        person: { ...ROSA, firstName },
      });
    await record('owed by Ana', LoanDirection.Borrowed);
    await record('owed to Ana', LoanDirection.Lent);
    const paid = await record('paid', LoanDirection.Borrowed);
    await service.addMovement(ana.id, paid.id, { ...PAYMENT, amount: '500' });
    const people = async (query: string) =>
      dataOf<LoanResponseDto[]>(await send('get', query))
        .map(({ person }) => person?.firstName)
        .sort();

    expect(await people('')).toEqual(['owed by Ana', 'owed to Ana', 'paid']);
    expect(await people('?direction=lent')).toEqual(['owed to Ana']);
    expect(await people('?status=paid')).toEqual(['paid']);
    expect(await people('?direction=borrowed&status=pending')).toEqual([
      'owed by Ana',
    ]);
  });

  it('lends to another user by email, who does not see it', async () => {
    const toLuis = {
      ...CAR,
      direction: LoanDirection.Lent,
      person: undefined,
      email: ' Luis@Example.com',
    };
    const loan = dataOf(await send('post', '', toLuis));
    expect(loan).toMatchObject({
      direction: 'lent',
      person: null,
      email: 'luis@example.com',
    });
    expect(await send('get', '', undefined, luisToken)).toMatchObject({
      body: { data: [] },
    });
    // A person takes the place of the email.
    expect(
      dataOf(await send('patch', `/${loan.id}`, { person: ROSA })),
    ).toMatchObject({ person: { ...ROSA, relationship: null }, email: null });
  });

  it('sends the extra to the principal without moving the next date', async () => {
    const { id } = await service.create(ana.id, CAR);
    const paid = await send('post', `/${id}/movements`, {
      ...PAYMENT,
      amount: '150',
      principalAmount: '100',
    });
    expect(dataOf<LoanMovementResponseDto>(paid)).toMatchObject({
      amount: '150.00',
      principalAmount: '100.00',
      extraAmount: '100.00',
    });
    // One installment is covered, not three. 10 % of 350 on 02-10.
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      remainingPrincipal: '350.00',
      remainingInterest: '35.00',
      nextPaymentDate: '2026-02-28',
    });
  });

  it('pays off the whole debt', async () => {
    const { id } = await service.create(ana.id, CAR);
    await service.addMovement(ana.id, id, { ...PAYMENT, amount: '50' });
    const paid = await send('post', `/${id}/payoff`, { date: '2026-02-15' });
    expect(paid.status).toBe(201);
    // 450 and its 10 % of 02-10.
    expect(dataOf<LoanMovementResponseDto>(paid)).toMatchObject({
      type: 'payment',
      amount: '495.00',
      date: '2026-02-15',
    });
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      // The interest that was paid stays in the loan.
      interestAmount: '45.00',
      remainingAmount: '0.00',
      remainingPrincipal: '0.00',
      status: 'paid',
    });
  });

  it('keeps the old payments of a paid loan', async () => {
    const { id } = await service.create(ana.id, CAR);
    const old = await service.addMovement(ana.id, id, PAYMENT);
    await app
      .get(DataSource)
      .query(
        `UPDATE "loan_movements" SET "created_at" = now() - INTERVAL '3 months'`,
      );
    const last = await service.payOff(ana.id, id, { date: '2026-02-15' });
    const expired = {
      status: 409,
      body: { error: { code: 'RECORD_LOCKED' } },
    };

    expect(await send('delete', `/${id}/movements/${old.id}`)).toMatchObject(
      expired,
    );
    const change = { amount: '900' };
    expect(await send('patch', `/${id}`, change)).toMatchObject(expired);
    // Deleting the whole loan is no way around it.
    expect(await send('delete', `/${id}`)).toMatchObject(expired);
    expect(await service.get(ana.id, id)).toMatchObject({
      paidAmount: '544.99',
    });

    // The recent one can go, and the loan isn't paid any more.
    const recent = await send('delete', `/${id}/movements/${last.id}`);
    expect(recent.status).toBe(200);
    expect((await send('delete', `/${id}/movements/${old.id}`)).status).toBe(
      200,
    );
  });

  it('does not pay off a debt whose stored payments are more than it', async () => {
    const { id } = await service.create(ana.id, CAR);
    await app
      .get(DataSource)
      .getRepository(LoanMovement)
      .insert({
        id: UNKNOWN.slice(1),
        loanId: id,
        type: LoanMovementType.Payment,
        amount: '99999',
        date: '2026-02-10',
      });
    await expect(
      service.payOff(ana.id, id, { date: '2026-02-15' }),
    ).rejects.toMatchObject({ errorCode: 'PAYMENT_EXCEEDS_LOAN' });
  });

  it('hides the loans and movements of other users', async () => {
    const { id } = await service.create(ana.id, CAR);
    const movement = await service.addMovement(ana.id, id, PAYMENT);
    const other = await service.create(ana.id, CAR);
    const as = (
      method: 'get' | 'post' | 'patch' | 'delete',
      path: string,
      body?: object,
    ) => send(method, path, body, luisToken);

    const answers = [
      await as('get', `/${id}`),
      await as('patch', `/${id}`, { amount: '900' }),
      await as('delete', `/${id}`),
      await as('get', `/${id}/movements`),
      await as('post', `/${id}/movements`, PAYMENT),
      await as('post', `/${id}/payoff`, { date: '2026-02-15' }),
      await as('delete', `/${id}/movements/${movement.id}`),
      // Her own payment, but through another loan.
      await send('delete', `/${other.id}/movements/${movement.id}`),
    ];

    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
    expect(await as('get', '')).toMatchObject({ body: { data: [] } });
    expect(await service.get(ana.id, id)).toMatchObject({
      amount: '500.00',
      paidAmount: '50.10',
    });
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const { id } = await service.create(ana.id, CAR);
    await service.addMovement(ana.id, id, PAYMENT);
    const wrong = { amount: 25.5, date: '15/01/2026' };
    const invalid = { ...CAR, ...wrong, frequency: 'yearly', direction: 'x' };
    const early = { firstPaymentDate: '2026-01-09' };
    // The largest amount: it must not overflow the column.
    const huge = { ...PAYMENT, amount: '9999999999.99' };

    const settled = await service.create(ana.id, CAR);
    await service.payOff(ana.id, settled.id, { date: '2026-01-31' });
    await app
      .get(DataSource)
      .query(`UPDATE "loan_movements" SET "created_at" = '2020-01-01'`);
    const [oldPayment] = (
      await service.listMovements(ana.id, settled.id, { limit: 1 })
    ).items;
    const payOff = (loan: string, date: string) =>
      send('post', `/${loan}/payoff`, { date });
    const byEmail = (email: string) =>
      send('post', '', { ...CAR, person: undefined, email });
    const tooMuchPrincipal = { ...PAYMENT, principalAmount: '50.11' };

    const answers = [
      [
        '/{id}',
        'patch',
        409,
        await send('patch', `/${settled.id}`, { amount: '900' }),
      ],
      ['/{id}', 'delete', 409, await send('delete', `/${settled.id}`)],
      [
        '/{id}/movements/{movementId}',
        'delete',
        409,
        await send(
          'delete',
          `/${settled.id}/movements/${oldPayment?.id ?? ''}`,
        ),
      ],
      ['', 'post', 400, await byEmail('nobody@example.com')],
      ['', 'post', 400, await byEmail('ana@example.com')],
      ['', 'post', 400, await send('post', '', { ...CAR, person: undefined })],
      [
        '/{id}',
        'patch',
        400,
        await send('patch', `/${id}`, {
          person: ROSA,
          email: 'luis@example.com',
        }),
      ],
      [
        '/{id}/movements',
        'post',
        400,
        await send('post', `/${id}/movements`, tooMuchPrincipal),
      ],
      ['/{id}/payoff', 'post', 400, await payOff(id, '15/01/2026')],
      ['/{id}/payoff', 'post', 400, await payOff(id, '2026-01-09')],
      ['/{id}/payoff', 'post', 400, await payOff(id, '2026-01-20')],
      ['/{id}/payoff', 'post', 400, await payOff(settled.id, '2026-02-15')],
      [
        '/{id}/payoff',
        'post',
        404,
        await payOff(UNKNOWN.slice(1), '2026-02-15'),
      ],
      ['', 'post', 400, await send('post', '', invalid)],
      ['', 'post', 400, await send('post', '', { ...CAR, isAdmin: 1 })],
      ['', 'post', 400, await send('post', '', { ...CAR, ...early })],
      [
        '',
        'post',
        400,
        await send('post', '', { ...CAR, interestPeriod: null }),
      ],
      ['', 'post', 401, await send('post', '', CAR, 'x')],
      ['/{id}', 'get', 404, await send('get', '/not-a-uuid')],
      ['/{id}', 'patch', 400, await send('patch', `/${id}`, wrong)],
      ['/{id}', 'patch', 400, await send('patch', `/${id}`, early)],
      ['/{id}', 'patch', 400, await send('patch', `/${id}`, { amount: '45' })],
      ['/{id}', 'patch', 404, await send('patch', UNKNOWN, { amount: '1' })],
      ['/{id}', 'delete', 404, await send('delete', UNKNOWN)],
      [
        '/{id}/movements',
        'post',
        400,
        await send('post', `/${id}/movements`, wrong),
      ],
      [
        '/{id}/movements',
        'post',
        400,
        await send('post', `/${id}/movements`, huge),
      ],
      [
        '/{id}/movements',
        'post',
        400,
        await send('post', `/${id}/movements`, {
          ...PAYMENT,
          date: '2026-01-09',
        }),
      ],
      [
        '/{id}/movements',
        'post',
        404,
        await send('post', `${UNKNOWN}/movements`, PAYMENT),
      ],
      [
        '/{id}/movements',
        'get',
        404,
        await send('get', `${UNKNOWN}/movements`),
      ],
      [
        '/{id}/movements/{movementId}',
        'delete',
        404,
        await send('delete', `${UNKNOWN}/movements${UNKNOWN}`),
      ],
      [
        '/{id}/movements/{movementId}',
        'delete',
        404,
        await send('delete', `/${id}/movements/not-a-uuid`),
      ],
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
