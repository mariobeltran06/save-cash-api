import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankAccountsService } from '../src/bank-accounts/bank-accounts.service.js';
import { BankCreditsService } from '../src/bank-credits/bank-credits.service.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { AccountType } from '../src/savings/savings-enums.js';
import { SavingsService } from '../src/savings/savings.service.js';
import { TaxDebtResponseDto } from '../src/tax-debts/dto/tax-debt-response.dto.js';
import { TaxDebtsService } from '../src/tax-debts/tax-debts.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/tax-debts';
const BANK_CREDITS = '/api/v1/bank-credits';
/** With an amnesty, so that each of 9 installments is 100.00. */
const AMNESTY = {
  amount: '900',
  hasTaxAmnesty: true,
  date: '2026-01-10',
  firstPaymentDate: '2026-02-10',
};
/** 10.00 of interest every 50 days. */
const WITH_INTEREST = {
  ...AMNESTY,
  amount: '1000',
  hasTaxAmnesty: false,
  interestRate: '7.3',
  overdueInterestRate: '14.6',
};
const PAYMENT = { amount: '100', date: '2026-02-10' };

type Method = 'get' | 'post' | 'patch' | 'delete' | 'put';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = TaxDebtResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Tax debts (e2e)', () => {
  let app: INestApplication<App>;
  let service: TaxDebtsService;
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
  const february = () => monthTotals(app, ana.id, '2026-02');

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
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
    service = app.get(TaxDebtsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('is paid in installments, without interest in an amnesty', async () => {
    const created = await send('post', '', { ...AMNESTY, installments: 9 });
    expect(created.status).toBe(201);
    const debt = dataOf(created);
    // The exact body: no owner, and nothing that only a bank has.
    expect(debt).toEqual({
      id: expect.any(String) as string,
      amount: '900.00',
      hasTaxAmnesty: true,
      interestRate: null,
      overdueInterestRate: null,
      overdueAfterDays: 60,
      rateChanges: [],
      currentInterestRate: null,
      installments: 9,
      installmentAmount: '100.00',
      interestAmount: '0.00',
      paidAmount: '0.00',
      remainingAmount: '900.00',
      remainingPrincipal: '900.00',
      remainingInterest: '0.00',
      status: 'pending',
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
      lastPaymentDate: '2026-10-10',
      nextPaymentDate: '2026-02-10',
      nextPaymentAmount: '100.00',
      overdueInstallments: 1,
      affectsBalance: true,
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${debt.id}`;
    const paid = await send('post', `${path}/payments`, PAYMENT);
    expect(paid.status).toBe(201);
    const payment = dataOf<{ id: string }>(paid);
    expect(payment).toEqual({
      id: expect.any(String) as string,
      amount: '100.00',
      date: '2026-02-10',
      description: null,
      savingsAccount: null,
      bankAccount: null,
      attachment: null,
      createdAt: expect.any(String) as string,
    });
    expect(dataOf(await send('get', path))).toMatchObject({
      remainingAmount: '800.00',
      nextPaymentDate: '2026-03-10',
      overdueInstallments: 0,
    });
    const table = await send('get', `${path}/amortization?limit=1`);
    expect(table.body).toMatchObject({
      data: { totalPayment: '800.00', totalInterest: '0.00' },
      meta: { limit: 1, hasMore: true },
    });
    expect(
      dataOf<unknown[]>(await send('get', `${path}/payments`)),
    ).toHaveLength(1);
    await send('delete', `${path}/payments/${payment.id}`);

    // What is left, at once.
    const last = await send('post', `${path}/payoff`, { date: '2026-02-20' });
    expect(last.body).toMatchObject({ data: { amount: '900.00' } });
    expect(dataOf(await send('get', path))).toMatchObject({ status: 'paid' });
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
  });

  it('is paid at once by default, with daily interest', async () => {
    const debt = dataOf(await send('post', '', WITH_INTEREST));
    // 50 days after January 10th.
    expect(debt).toMatchObject({
      hasTaxAmnesty: false,
      interestRate: '7.30',
      overdueInterestRate: '14.60',
      currentInterestRate: '7.30',
      installments: 1,
      lastPaymentDate: '2026-02-10',
      remainingAmount: '1010.00',
      remainingInterest: '10.00',
      nextPaymentAmount: '1010.00',
    });
    const paid = await send('post', `/${debt.id}/payoff`, {
      date: '2026-03-01',
    });
    expect(paid.body).toMatchObject({ data: { amount: '1010.00' } });
    expect(dataOf(await send('get', `/${debt.id}`))).toMatchObject({
      status: 'paid',
      interestAmount: '10.00',
    });
  });

  it('needs a rate only without an amnesty, also when it changes', async () => {
    const { interestRate, overdueInterestRate, ...noRate } = WITH_INTEREST;
    const { id } = await service.create(ana.id, WITH_INTEREST);
    const change = async (body: object) => {
      const response = await send('patch', `/${id}`, body);
      const { data, error } = response.body as {
        data: TaxDebtResponseDto | null;
        error: { code: string } | null;
      };
      return error?.code ?? [data?.interestRate, data?.remainingAmount];
    };
    for (const rate of [{ interestRate }, { overdueInterestRate }]) {
      expect(
        (await send('post', '', { ...noRate, ...rate })).body,
      ).toMatchObject({ error: { code: 'INTEREST_RATE_REQUIRED' } });
    }
    // Without saying it, there's no amnesty.
    const { hasTaxAmnesty, ...unsaid } = WITH_INTEREST;
    expect(dataOf(await send('post', '', unsaid))).toMatchObject({
      hasTaxAmnesty,
      interestRate: '7.30',
    });
    expect(
      (await send('post', '', { ...AMNESTY, interestRate })).body,
    ).toMatchObject({ error: { code: 'INTEREST_WITH_AMNESTY' } });

    expect(await change({ interestRate: null })).toBe('INTEREST_RATE_REQUIRED');
    expect(await change({ hasTaxAmnesty: true })).toEqual([null, '1000.00']);
    expect(await change({ hasTaxAmnesty: false, interestRate })).toBe(
      'INTEREST_RATE_REQUIRED',
    );
    const again = { hasTaxAmnesty: false, interestRate, overdueInterestRate };
    expect(await change(again)).toEqual(['7.30', '1010.00']);
    // The other fields leave the rate as it was.
    expect(await change({ amount: '2000', installments: 2 })).toEqual([
      '7.30',
      '2020.00',
    ]);
  });

  it('raises the rate after 60 days and keeps the later ones', async () => {
    // Day 60 is January 10th, and today, March 1st, is day 110.
    const { id } = await service.create(ana.id, {
      ...WITH_INTEREST,
      date: '2025-11-11',
    });
    const debt = async () => dataOf(await send('get', `/${id}`));
    expect(await debt()).toMatchObject({
      currentInterestRate: '14.60',
      interestAmount: '32.00',
    });

    const rates = {
      from: '2026-02-20',
      interestRate: '3.65',
      overdueInterestRate: '36.5',
    };
    const changed = await send('post', `/${id}/rates`, rates);
    expect(changed.status).toBe(201);
    // 10 days of 1.00, and the ones before as they were: 28.00.
    const saved = { ...rates, overdueInterestRate: '36.50' };
    expect(dataOf(changed)).toMatchObject({
      interestRate: '7.30',
      rateChanges: [saved],
      currentInterestRate: '36.50',
      interestAmount: '38.00',
    });
    const older = { ...rates, from: '2026-02-10', overdueInterestRate: '0' };
    await send('post', `/${id}/rates`, older);
    const same = { ...rates, overdueInterestRate: '73' };
    expect(dataOf(await send('post', `/${id}/rates`, same))).toMatchObject({
      rateChanges: [{ from: '2026-02-10' }, { from: '2026-02-20' }],
      // 12.00, 30 days of 0.40, 10 free ones and 10 of 2.00.
      interestAmount: '44.00',
    });

    await send('patch', `/${id}`, { hasTaxAmnesty: true });
    expect(await debt()).toMatchObject({ interestAmount: '0.00' });
    expect((await send('post', `/${id}/rates`, rates)).body).toMatchObject({
      error: { code: 'INTEREST_WITH_AMNESTY' },
    });
    const { hasTaxAmnesty, interestRate, overdueInterestRate } = WITH_INTEREST;
    await service.update(ana.id, id, {
      hasTaxAmnesty,
      interestRate,
      overdueInterestRate,
    });
    await service.deleteRates(ana.id, id, '2026-02-10');
    const removed = await send('delete', `/${id}/rates/2026-02-20`);
    expect(dataOf(removed)).toMatchObject({
      rateChanges: [],
      interestAmount: '32.00',
    });
    for (const from of ['2026-02-20', 'x']) {
      expect((await send('delete', `/${id}/rates/${from}`)).status).toBe(404);
    }
    const theirs = await send('post', `/${id}/rates`, rates, luisToken);
    expect(theirs.status).toBe(404);
  });

  it('raises the rate after the days that the user says', async () => {
    const terms = { ...WITH_INTEREST, date: '2025-11-11' };
    const debt = dataOf(
      await send('post', '', { ...terms, overdueAfterDays: 100 }),
    );
    // 100 days of 0.20 and 10 of 0.40.
    expect(debt).toMatchObject({
      overdueAfterDays: 100,
      interestAmount: '24.00',
    });
    for (const [overdueAfterDays, interestAmount, currentInterestRate] of [
      [110, '22.00', '7.30'],
      [0, '44.00', '14.60'],
    ]) {
      const changed = await send('patch', `/${debt.id}`, { overdueAfterDays });
      expect(dataOf(changed)).toMatchObject({
        overdueAfterDays,
        interestAmount,
        currentInterestRate,
      });
    }
    // The other changes keep them.
    const other = await send('patch', `/${debt.id}`, { description: 'Renta' });
    expect(dataOf(other)).toMatchObject({ overdueAfterDays: 0 });
  });

  it('only subtracts its payments, even when it is paid', async () => {
    const { id } = await service.create(ana.id, AMNESTY);
    const ignored = await service.create(ana.id, {
      ...AMNESTY,
      affectsBalance: false,
    });
    await service.payOff(ana.id, ignored.id, { date: '2026-02-10' });
    expect(await february()).toMatchObject({
      previousBalance: '0.00',
      loansOut: '0.00',
      balance: '0.00',
    });
    await service.addPayment(ana.id, id, PAYMENT);
    expect(await february()).toMatchObject({
      loansIn: '0.00',
      loansOut: '100.00',
      balance: '-100.00',
    });
    await service.payOff(ana.id, id, { date: '2026-02-11' });
    expect(await february()).toMatchObject({
      loansOut: '900.00',
      balance: '-900.00',
    });
  });

  it('is paid from an account, which gets the money back', async () => {
    const terms = {
      bankId: 'bac',
      name: 'Cuenta',
      initialBalance: '1000',
      date: '2026-01-01',
    };
    const savings = await app.get(SavingsService).create(ana.id, terms);
    const checking = await app
      .get(BankAccountsService)
      .create(ana.id, { ...terms, type: AccountType.Checking });
    const { id } = await service.create(ana.id, AMNESTY);
    const paid = await send('post', `/${id}/payments`, {
      ...PAYMENT,
      bankAccountId: checking.id,
    });
    expect(paid.body).toMatchObject({
      data: { bankAccount: { id: checking.id } },
    });
    const last = dataOf<{ id: string }>(
      await send('post', `/${id}/payoff`, {
        date: '2026-02-11',
        savingsAccountId: savings.id,
      }),
    );
    const balanceOf = async (path: string) =>
      dataOf<{ balance: string }>(await call('get', `/api/v1/${path}`)).balance;
    const inChecking = `bank-accounts/${checking.id}`;
    const inSavings = `savings-accounts/${savings.id}`;
    expect(await balanceOf(inChecking)).toBe('900.00');
    expect(await balanceOf(inSavings)).toBe('200.00');
    // 1000.00 in the checking account, less the 100.00 that it paid.
    expect(await february()).toMatchObject({ balance: '900.00' });

    await send('delete', `/${id}/payments/${last.id}`);
    expect(await balanceOf(inSavings)).toBe('1000.00');
  });

  it('is apart from the bank credits and from other users', async () => {
    const { id } = await service.create(ana.id, AMNESTY);
    const payment = await service.addPayment(ana.id, id, PAYMENT);
    const credit = await app.get(BankCreditsService).create(ana.id, {
      amount: '500',
      interestRate: '0',
      term: 5,
      bankId: 'bac',
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
    });
    const idsOf = async (path: string, token = anaToken) =>
      dataOf<{ id: string }[]>(await call('get', path, undefined, token)).map(
        (item) => item.id,
      );
    expect(await idsOf(`${PATH}?status=pending`)).toEqual([id]);
    expect(await idsOf(`${PATH}?status=paid`)).toEqual([]);
    expect(await idsOf(BANK_CREDITS)).toEqual([credit.id]);
    expect(await idsOf(PATH, luisToken)).toEqual([]);

    const answers = [
      await send('get', `/${credit.id}`),
      await call('delete', `${BANK_CREDITS}/${id}`),
      await call('post', `${BANK_CREDITS}/${id}/payments`, PAYMENT),
      await send('get', `/${id}`, undefined, luisToken),
      await send('patch', `/${id}`, { amount: '1' }, luisToken),
      await send('post', `/${id}/payoff`, PAYMENT, luisToken),
      await send('delete', `/${id}`, undefined, luisToken),
    ];
    expect(answers.map(({ status }) => status)).toEqual([
      404, 404, 404, 404, 404, 400, 404,
    ]);

    const receipt = `${id}/payments/${payment.id}/attachment`;
    const upload = (path: string, token = anaToken) =>
      request(app.getHttpServer())
        .put(`${path}/${receipt}`)
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from('%PDF-1.7\n%%EOF'), {
          filename: 'recibo.pdf',
          contentType: 'application/pdf',
        });
    expect((await upload(BANK_CREDITS)).status).toBe(404);
    expect((await upload(PATH, luisToken)).status).toBe(404);
    expect((await upload(PATH)).status).toBe(200);
    expect((await call('get', `${PATH}/${receipt}`)).status).toBe(200);
    expect((await call('delete', `${PATH}/${receipt}`)).status).toBe(200);
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const { id } = await service.create(ana.id, AMNESTY);
    const payment = await service.addPayment(ana.id, id, PAYMENT);
    const dated = await service.create(ana.id, WITH_INTEREST);
    const debt = `${PATH}/{id}`;
    const payments = `${debt}/payments`;
    const tooMuch = await send('post', `/${id}/payments`, {
      ...PAYMENT,
      amount: '800.01',
    });
    const early = await send('post', `/${id}/payments`, {
      ...PAYMENT,
      date: '2026-01-09',
    });
    const below = await send('patch', `/${id}`, { amount: '50' });
    await service.payOff(ana.id, id, { date: '2026-02-15' });
    const nothing = await send('post', `/${id}/payoff`, { date: '2026-02-16' });
    await app
      .get(DataSource)
      .query(
        `UPDATE "bank_credit_payments" SET "created_at" = now() - INTERVAL '3 months'`,
      );

    const answers = [
      [
        PATH,
        'post',
        'INTEREST_RATE_REQUIRED',
        await send('post', '', { ...AMNESTY, hasTaxAmnesty: false }),
      ],
      [
        PATH,
        'post',
        'INTEREST_WITH_AMNESTY',
        await send('post', '', { ...AMNESTY, interestRate: '5' }),
      ],
      [
        PATH,
        'post',
        'INVALID_PAYMENT_DATE',
        await send('post', '', { ...AMNESTY, firstPaymentDate: '2026-01-09' }),
      ],
      [
        `${debt}/rates`,
        'post',
        'INVALID_RATE_DATE',
        await send('post', `/${dated.id}/rates`, {
          from: WITH_INTEREST.date,
          interestRate: '1',
          overdueInterestRate: '1',
        }),
      ],
      [
        `${debt}/rates/{from}`,
        'delete',
        'NOT_FOUND',
        await send('delete', `/${dated.id}/rates/2026-04-21`),
      ],
      [payments, 'post', 'PAYMENT_EXCEEDS_CREDIT', tooMuch],
      [payments, 'post', 'PAYMENT_BEFORE_CREDIT', early],
      [debt, 'patch', 'CREDIT_BELOW_PAID', below],
      [`${debt}/payoff`, 'post', 'CREDIT_ALREADY_PAID', nothing],
      [
        debt,
        'patch',
        'RECORD_LOCKED',
        await send('patch', `/${id}`, { amount: '5000' }),
      ],
      [debt, 'delete', 'RECORD_LOCKED', await send('delete', `/${id}`)],
      [
        `${payments}/{paymentId}`,
        'delete',
        'RECORD_LOCKED',
        await send('delete', `/${id}/payments/${payment.id}`),
      ],
      [debt, 'get', 'NOT_FOUND', await send('get', '/not-a-uuid')],
    ] as const;
    for (const [route, method, code, response] of answers) {
      expect(response.body).toMatchObject({ error: { code } });
      const documented = paths[route]?.[method]?.responses[response.status];
      expect(documented, `${route} ${code}`).toHaveProperty(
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
