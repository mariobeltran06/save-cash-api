import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankCreditPayment } from '../src/bank-credits/bank-credit-payment.entity.js';
import { BankCreditsService } from '../src/bank-credits/bank-credits.service.js';
import {
  ExtraPaymentEffect,
  TermUnit,
} from '../src/bank-credits/credit-enums.js';
import { AmortizationResponseDto } from '../src/bank-credits/dto/amortization.dto.js';
import { BankCreditResponseDto } from '../src/bank-credits/dto/bank-credit-response.dto.js';
import { CreditPaymentResponseDto } from '../src/bank-credits/dto/credit-payment-response.dto.js';
import { BankResponseDto } from '../src/banks/dto/bank-response.dto.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/bank-credits';
const UNKNOWN = '/019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const HOUSE = {
  bankId: 'banco-agricola',
  amount: '5000',
  interestRate: '12',
  insuranceAmount: '3',
  term: 36,
  date: '2026-01-10',
  firstPaymentDate: '2026-02-10',
};
const PAYMENT = { amount: '169.05', date: '2026-02-10' };

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = BankCreditResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};
const failure = (status: number, code: string) => ({
  status,
  body: { error: { code } },
});

describe('Bank credits (e2e)', () => {
  let app: INestApplication<App>;
  let service: BankCreditsService;
  let ana: User;
  let anaToken: string;
  let luisToken: string;

  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const send = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path = '',
    body?: object,
    token = anaToken,
  ): Promise<Response> => call(method, PATH + path, body, token);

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
    service = app.get(BankCreditsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('lists all the banks at once, in order', async () => {
    const all = await call('get', '/api/v1/banks');
    expect(all.body).toMatchObject({ meta: null });
    const banks = dataOf<BankResponseDto[]>(all);
    expect(banks).toHaveLength(73);
    expect(banks[1]).toEqual({
      id: 'banco-agricola',
      name: 'Banco Agrícola',
      type: 'bank',
    });

    const some = await call('get', '/api/v1/banks?type=savings_and_loan');
    expect(dataOf<BankResponseDto[]>(some)).toHaveLength(4);
    const cajas = await call('get', '/api/v1/banks?type=credit_union');
    expect(dataOf<BankResponseDto[]>(cajas)).toHaveLength(47);

    const wrong = await call('get', '/api/v1/banks?type=x');
    expect(wrong.status).toBe(400);
    const docs = await request(app.getHttpServer()).get('/docs-json');
    expect(JSON.stringify(docs.body)).toContain(JSON.stringify(wrong.body));
  });

  it('records, reads, corrects and deletes a credit', async () => {
    const created = await send('post', '', HOUSE);
    expect(created.status).toBe(201);
    const credit = dataOf(created);
    // The exact body: no owner.
    expect(credit).toEqual({
      id: expect.any(String) as string,
      bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
      amount: '5000.00',
      interestRate: '12.00',
      lateInterestRate: '0.00',
      term: 36,
      termUnit: 'months',
      installmentAmount: '169.05',
      insuranceAmount: '3.00',
      // 36 days.
      interestAmount: '59.18',
      paidAmount: '0.00',
      insurancePaid: '0.00',
      lateInterestPaid: '0.00',
      remainingAmount: '5059.18',
      remainingPrincipal: '5000.00',
      remainingInterest: '59.18',
      remainingLateInterest: '0.00',
      status: 'pending',
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
      lastPaymentDate: '2029-01-10',
      nextPaymentDate: '2026-02-10',
      nextPaymentAmount: '169.05',
      overdueInstallments: 1,
      principalPaymentDays: [],
      extraPaymentEffect: 'shorter_term',
      affectsBalance: true,
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${credit.id}`;
    const changes = {
      bankId: 'bac',
      term: 3,
      termUnit: TermUnit.Years,
      installmentAmount: '170',
      principalPaymentDays: [15, 30],
      description: 'Casa',
    };
    const corrected = dataOf(await send('patch', path, changes));
    expect(corrected).toMatchObject({
      bank: { id: 'bac' },
      term: 3,
      termUnit: 'years',
      installmentAmount: '170.00',
      principalPaymentDays: [15, 30],
    });
    expect(dataOf(await send('patch', path, {}))).toEqual(corrected);
    const automatic = { installmentAmount: null };
    expect(dataOf(await send('patch', path, automatic))).toMatchObject({
      installmentAmount: '169.05',
    });

    await service.addPayment(ana.id, credit.id, PAYMENT);
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
    const payments = app.get(DataSource).getRepository(BankCreditPayment);
    expect(await payments.countBy({ creditId: credit.id })).toBe(0);
  });

  it('raises what is due with the late interest', async () => {
    const { id } = await service.create(ana.id, {
      ...HOUSE,
      lateInterestRate: '36.5',
    });
    // 115.09 at 0.1 % a day, for 5 days.
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      remainingLateInterest: '0.58',
      nextPaymentAmount: '169.63',
    });
    const paid = await send('post', `/${id}/payments`, {
      amount: '169.63',
      date: '2026-02-15',
    });
    expect(paid.status).toBe(201);
    expect(dataOf<CreditPaymentResponseDto>(paid)).toEqual({
      id: expect.any(String) as string,
      amount: '169.63',
      principalAmount: '0.00',
      insuranceAmount: '3.00',
      lateInterestAmount: null,
      date: '2026-02-15',
      description: null,
      savingsAccount: null,
      bankAccount: null,
      attachment: null,
      createdAt: expect.any(String) as string,
    });
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      lateInterestPaid: '0.58',
      insurancePaid: '3.00',
      remainingLateInterest: '0.00',
      nextPaymentDate: '2026-03-10',
      nextPaymentAmount: '169.05',
      overdueInstallments: 0,
    });
  });

  it('shows the amortization table', async () => {
    const { id } = await service.create(ana.id, HOUSE);
    await service.addPayment(ana.id, id, PAYMENT);
    const table = async (query = '') =>
      dataOf<AmortizationResponseDto>(
        await send('get', `/${id}/amortization${query}`),
      );

    const original = await table('?view=original&limit=100');
    expect(original).toMatchObject({
      totalPayment: '6085.47',
      totalInterest: '977.47',
    });
    expect(original.installments).toHaveLength(36);
    expect(original.installments[0]).toEqual({
      number: 1,
      date: '2026-02-10',
      payment: '169.05',
      principal: '115.09',
      interest: '50.96',
      insurance: '3.00',
      lateInterest: '0.00',
      balance: '4884.91',
    });
    expect((await table('?limit=100')).installments).toEqual(
      original.installments.slice(1),
    );
  });

  it('pages the amortization table, with the totals of it all', async () => {
    const { id } = await service.create(ana.id, HOUSE);
    const read = (query: string) =>
      send('get', `/${id}/amortization?view=original${query}`);

    const first = await read('');
    const { meta } = first.body as SuccessEnvelope<AmortizationResponseDto>;
    expect(meta).toMatchObject({ limit: 20, hasMore: true });
    const cursor = `&cursor=${meta?.nextCursor ?? ''}`;
    const second = await read(cursor);

    expect(second.body).toMatchObject({ meta: { hasMore: false } });
    const pages = [first, second].map((page) =>
      dataOf<AmortizationResponseDto>(page),
    );
    expect(
      pages.flatMap(({ installments }) =>
        installments.map((row) => row.number),
      ),
    ).toEqual(Array.from({ length: 36 }, (_, index) => index + 1));
    expect(pages.map(({ totalPayment }) => totalPayment)).toEqual([
      '6085.47',
      '6085.47',
    ]);
    // The cursor is only for its view.
    expect(
      (
        await send(
          'get',
          `/${id}/amortization?cursor=${meta?.nextCursor ?? ''}`,
        )
      ).body,
    ).toMatchObject({ error: { code: 'INVALID_CURSOR' } });
  });

  it('takes extra payments only on the allowed days', async () => {
    const { id } = await service.create(ana.id, {
      ...HOUSE,
      principalPaymentDays: [15],
      extraPaymentEffect: ExtraPaymentEffect.LowerInstallment,
    });
    await service.addPayment(ana.id, id, PAYMENT);
    const extra = (date: string) =>
      send('post', `/${id}/payments`, {
        amount: '1000',
        principalAmount: '1000',
        date,
      });

    expect(await extra('2026-02-14')).toMatchObject(
      failure(400, 'PRINCIPAL_PAYMENT_NOT_ALLOWED'),
    );
    const paid = await extra('2026-02-15');
    expect(dataOf<CreditPaymentResponseDto>(paid)).toMatchObject({
      principalAmount: '1000.00',
      insuranceAmount: '0.00',
    });
    const lower = dataOf(await send('get', `/${id}`));
    expect(lower).toMatchObject({
      remainingPrincipal: '3884.91',
      nextPaymentDate: '2026-03-10',
      lastPaymentDate: '2029-01-10',
    });
    expect(Number(lower.installmentAmount)).toBeLessThan(136);

    const shorter = await send('patch', `/${id}`, {
      extraPaymentEffect: 'shorter_term',
    });
    expect(dataOf(shorter)).toMatchObject({
      installmentAmount: '169.05',
      lastPaymentDate: '2028-05-10',
    });
  });

  it('pays off the credit and keeps its old payments', async () => {
    const { id } = await service.create(ana.id, HOUSE);
    const old = await service.addPayment(ana.id, id, PAYMENT);
    await app
      .get(DataSource)
      .query(
        `UPDATE "bank_credit_payments" SET "created_at" = now() - INTERVAL '3 months'`,
      );
    const paid = await send('post', `/${id}/payoff`, { date: '2026-02-15' });
    const last = dataOf<CreditPaymentResponseDto>(paid);
    // 4884.91 and 5 days of interest.
    expect(last).toMatchObject({ amount: '4892.94', insuranceAmount: '0.00' });
    expect(dataOf(await send('get', `/${id}`))).toMatchObject({
      status: 'paid',
      remainingAmount: '0.00',
      nextPaymentDate: null,
      nextPaymentAmount: null,
      lastPaymentDate: null,
    });
    const listed = async (query: string) =>
      dataOf<BankCreditResponseDto[]>(await send('get', query)).length;
    expect(await listed('?status=paid&bankId=banco-agricola')).toBe(1);
    expect(await listed('?status=pending')).toBe(0);
    expect(await listed('?bankId=bac')).toBe(0);

    const locked = failure(409, 'RECORD_LOCKED');
    const oldPath = `/${id}/payments/${old.id}`;
    expect(await send('delete', oldPath)).toMatchObject(locked);
    expect(await send('patch', `/${id}`, { term: 40 })).toMatchObject(locked);
    expect(await send('delete', `/${id}`)).toMatchObject(locked);
    // The recent one can go, and the credit is owed again.
    const lastPath = `/${id}/payments/${last.id}`;
    expect((await send('delete', lastPath)).status).toBe(200);
    expect((await send('delete', oldPath)).status).toBe(200);
  });

  it('never takes more than what is left, even at the same time', async () => {
    const { id } = await service.create(ana.id, { ...HOUSE, amount: '100' });
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        service.addPayment(ana.id, id, {
          amount: '40',
          insuranceAmount: '0',
          date: '2026-01-10',
        }),
      ),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      2,
    );
    expect(await service.get(ana.id, id)).toMatchObject({
      paidAmount: '80.00',
    });
  });

  it('counts in the balance until it is paid', async () => {
    const { id } = await service.create(ana.id, HOUSE);
    await service.create(ana.id, { ...HOUSE, affectsBalance: false });
    await service.addPayment(ana.id, id, PAYMENT);
    const february = () => monthTotals(app, ana.id, '2026-02');

    expect(await february()).toMatchObject({
      previousBalance: '5000.00',
      loansIn: '0.00',
      loansOut: '169.05',
      balance: '4830.95',
    });
    await service.payOff(ana.id, id, { date: '2026-02-15' });
    expect(await february()).toMatchObject({
      previousBalance: '0.00',
      loansOut: '0.00',
      balance: '0.00',
    });
  });

  it('does not pay off a debt whose stored payments are more than it', async () => {
    const { id } = await service.create(ana.id, HOUSE);
    await app
      .get(DataSource)
      .getRepository(BankCreditPayment)
      .insert({
        id: UNKNOWN.slice(1),
        creditId: id,
        amount: '99999',
        date: '2026-02-10',
      });
    await expect(
      service.payOff(ana.id, id, { date: '2026-02-15' }),
    ).rejects.toMatchObject({ errorCode: 'PAYMENT_EXCEEDS_CREDIT' });
  });

  it('hides the credits and payments of other users', async () => {
    const { id } = await service.create(ana.id, HOUSE);
    const payment = await service.addPayment(ana.id, id, PAYMENT);
    const other = await service.create(ana.id, HOUSE);
    const as = (
      method: 'get' | 'post' | 'patch' | 'delete',
      path: string,
      body?: object,
    ) => send(method, path, body, luisToken);

    const answers = [
      await as('get', `/${id}`),
      await as('get', `/${id}/amortization`),
      await as('patch', `/${id}`, { amount: '900' }),
      await as('delete', `/${id}`),
      await as('get', `/${id}/payments`),
      await as('post', `/${id}/payments`, PAYMENT),
      await as('post', `/${id}/payoff`, { date: '2026-02-15' }),
      await as('delete', `/${id}/payments/${payment.id}`),
      // Her own payment, but through another credit.
      await send('delete', `/${other.id}/payments/${payment.id}`),
    ];

    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
    expect(await as('get', '')).toMatchObject({ body: { data: [] } });
    expect(await service.get(ana.id, id)).toMatchObject({
      paidAmount: '169.05',
    });
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const { id } = await service.create(ana.id, HOUSE);
    await service.addPayment(ana.id, id, { ...PAYMENT, amount: '1000' });
    const paid = await service.create(ana.id, HOUSE);
    await service.payOff(ana.id, paid.id, { date: '2026-02-10' });
    const pay = (body: object) =>
      send('post', `/${id}/payments`, { ...PAYMENT, ...body });
    const payOff = (credit: string, date: string) =>
      send('post', `/${credit}/payoff`, { date });
    const change = (body: object) => send('patch', `/${id}`, body);

    const answers = [
      [
        '',
        'post',
        'BANK_NOT_FOUND',
        await send('post', '', { ...HOUSE, bankId: 'x' }),
      ],
      [
        '',
        'post',
        'INVALID_PAYMENT_DATE',
        await send('post', '', { ...HOUSE, firstPaymentDate: '2026-01-09' }),
      ],
      [
        '',
        'post',
        'INVALID_TERM',
        await send('post', '', { ...HOUSE, term: 41, termUnit: 'years' }),
      ],
      [
        '',
        'post',
        'INVALID_INSURANCE_AMOUNT',
        await send('post', '', { ...HOUSE, installmentAmount: '3' }),
      ],
      [
        '/{id}',
        'patch',
        'PAYMENT_BEFORE_CREDIT',
        await change({ date: '2026-02-11', firstPaymentDate: '2026-03-10' }),
      ],
      ['/{id}', 'patch', 'CREDIT_BELOW_PAID', await change({ amount: '900' })],
      // The largest amount: it must not overflow the column.
      [
        '/{id}/payments',
        'post',
        'PAYMENT_EXCEEDS_CREDIT',
        await pay({ amount: '9999999999.99' }),
      ],
      [
        '/{id}/payments',
        'post',
        'PAYMENT_BEFORE_CREDIT',
        await pay({ date: '2026-01-09' }),
      ],
      [
        '/{id}/payments',
        'post',
        'INVALID_PAYMENT_PARTS',
        await pay({ insuranceAmount: '170' }),
      ],
      [
        '/{id}/payments',
        'post',
        'PRINCIPAL_PAYMENT_NOT_ALLOWED',
        await pay({ date: '2026-02-11', principalAmount: '1' }),
      ],
      [
        '/{id}/payoff',
        'post',
        'CREDIT_ALREADY_PAID',
        await payOff(paid.id, '2026-02-15'),
      ],
      [
        '/{id}/payoff',
        'post',
        'PAYMENT_BEFORE_CREDIT',
        await payOff(id, '2026-01-09'),
      ],
      [
        '/{id}/payoff',
        'post',
        'PAYMENT_EXCEEDS_CREDIT',
        await payOff(id, '2026-02-01'),
      ],
      [
        '/{id}/amortization',
        'get',
        'VALIDATION_ERROR',
        await send('get', `/${id}/amortization?view=x`),
      ],
      ['/{id}', 'get', 'NOT_FOUND', await send('get', '/not-a-uuid')],
      [
        '/{id}/payments/{paymentId}',
        'delete',
        'NOT_FOUND',
        await send('delete', `/${id}/payments/not-a-uuid`),
      ],
      [
        '/{id}/payments/{paymentId}',
        'delete',
        'NOT_FOUND',
        await send('delete', `${UNKNOWN}/payments${UNKNOWN}`),
      ],
    ] as const;

    for (const [route, method, code, response] of answers) {
      expect(response.body).toMatchObject({ error: { code } });
      const documented =
        paths[PATH + route]?.[method]?.responses[response.status];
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

  it('takes the largest amounts', async () => {
    const huge = {
      ...HOUSE,
      amount: '9999999999.99',
      interestRate: '100',
      lateInterestRate: '100',
      term: 480,
      date: '1000-01-01',
      firstPaymentDate: '1000-01-01',
    };
    const created = await send('post', '', huge);
    expect(created.status).toBe(201);
    const { id } = dataOf(created);
    expect((await send('get', `/${id}/amortization`)).status).toBe(200);
    const paid = await send('post', `/${id}/payoff`, { date: '2026-02-15' });
    expect(paid.status).toBe(201);
  });
});
