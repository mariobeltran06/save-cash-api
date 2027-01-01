import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BankCreditsService } from '../src/bank-credits/bank-credits.service.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { CardPaymentType } from '../src/credit-cards/card-enums.js';
import { CreditCardsService } from '../src/credit-cards/credit-cards.service.js';
import { CreditCardResponseDto } from '../src/credit-cards/dto/credit-card-response.dto.js';
import { ExtraFinancingResponseDto } from '../src/extra-financings/dto/extra-financing-response.dto.js';
import { ExtraFinancingsService } from '../src/extra-financings/extra-financings.service.js';
import { User } from '../src/users/user.entity.js';
import { monthTotals } from './month-totals.js';

const PATH = '/api/v1/extra-financings';
const CARDS = '/api/v1/credit-cards';
const BANK_CREDITS = '/api/v1/bank-credits';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const VISA = {
  bankId: 'banco-agricola',
  name: 'Visa Oro',
  lastFourDigits: '4321',
  creditLimit: '1000',
  interestRate: '36',
  closingDay: 5,
  paymentDay: 25,
  date: '2026-01-05',
};
/** Without interest, so that each installment is 100.00. */
const TERMS = {
  amount: '1200',
  interestRate: '0',
  term: 12,
  date: '2026-01-10',
};
const PAYMENT = { amount: '100', date: '2026-02-15' };

type Method = 'get' | 'post' | 'patch' | 'delete';

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = ExtraFinancingResponseDto>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Extra financings (e2e)', () => {
  let app: INestApplication<App>;
  let service: ExtraFinancingsService;
  let cards: CreditCardsService;
  let ana: User;
  let anaToken: string;
  let luis: User;
  let luisToken: string;
  let cardId: string;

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
  const add = (change: object = {}) =>
    service.create(ana.id, { ...TERMS, creditCardId: cardId, ...change });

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
    service = app.get(ExtraFinancingsService);
    cards = app.get(CreditCardsService);
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [luis, luisToken] = await signUp('luis');
    ({ id: cardId } = await cards.create(ana.id, VISA));
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('records, reads, corrects, pays and deletes one', async () => {
    const created = await send('post', '', { ...TERMS, creditCardId: cardId });
    expect(created.status).toBe(201);
    const financing = dataOf(created);
    // The exact body: no owner.
    expect(financing).toEqual({
      id: expect.any(String) as string,
      creditCard: { id: cardId, name: 'Visa Oro', lastFourDigits: '4321' },
      bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
      amount: '1200.00',
      interestRate: '0.00',
      lateInterestRate: '0.00',
      term: 12,
      termUnit: 'months',
      installmentAmount: '100.00',
      insuranceAmount: '0.00',
      interestAmount: '0.00',
      paidAmount: '0.00',
      insurancePaid: '0.00',
      lateInterestPaid: '0.00',
      remainingAmount: '1200.00',
      remainingPrincipal: '1200.00',
      remainingInterest: '0.00',
      remainingLateInterest: '0.00',
      status: 'pending',
      date: '2026-01-10',
      // The one of the statement that closes on February 5th.
      firstPaymentDate: '2026-02-25',
      lastPaymentDate: '2027-01-25',
      nextPaymentDate: '2026-02-25',
      nextPaymentAmount: '100.00',
      overdueInstallments: 0,
      principalPaymentDays: [],
      extraPaymentEffect: 'shorter_term',
      affectsBalance: true,
      description: null,
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `/${financing.id}`;
    const changes = { firstPaymentDate: '2026-02-10', term: 10 };
    expect(dataOf(await send('patch', path, changes))).toMatchObject({
      installmentAmount: '120.00',
      overdueInstallments: 1,
    });
    const paid = await send('post', `${path}/payments`, PAYMENT);
    expect(paid.status).toBe(201);
    const { id: paymentId } = dataOf<{ id: string }>(paid);
    expect(dataOf(await send('get', path))).toMatchObject({
      remainingAmount: '1100.00',
    });
    const table = await send('get', `${path}/amortization?limit=1`);
    expect(table.body).toMatchObject({
      data: { totalPayment: '1100.00' },
      meta: { limit: 1, hasMore: true },
    });
    expect((await send('delete', `${path}/payments/${paymentId}`)).status).toBe(
      200,
    );
    expect(dataOf<unknown[]>(await send('get', `${path}/payments`))).toEqual(
      [],
    );
    const last = await send('post', `${path}/payoff`, { date: '2026-02-15' });
    expect(last.body).toMatchObject({ data: { amount: '1200.00' } });
    expect((await send('delete', path)).status).toBe(200);
    expect((await send('get', path)).status).toBe(404);
  });

  it('lists them by card and status, apart from the bank credits', async () => {
    const other = await cards.create(ana.id, VISA);
    const { id } = await add();
    await add({ creditCardId: other.id });
    const credits = app.get(BankCreditsService);
    const credit = await credits.create(ana.id, {
      ...TERMS,
      bankId: 'bac',
      firstPaymentDate: '2026-02-10',
    });
    const payment = await service.addPayment(ana.id, id, PAYMENT);

    const idsOf = async (path: string) =>
      dataOf<{ id: string }[]>(await call('get', path)).map((item) => item.id);
    expect(await idsOf(PATH)).toHaveLength(2);
    expect(
      await idsOf(`${PATH}?creditCardId=${cardId}&status=pending`),
    ).toEqual([id]);
    expect(await idsOf(`${PATH}?status=paid`)).toEqual([]);
    expect(await idsOf(BANK_CREDITS)).toEqual([credit.id]);

    const answers = [
      await send('get', `/${credit.id}`),
      await call('get', `${BANK_CREDITS}/${id}`),
      await call('delete', `${BANK_CREDITS}/${id}`),
      await call('post', `${BANK_CREDITS}/${id}/payments`, PAYMENT),
    ];
    expect(answers.map(({ status }) => status)).toEqual(Array(4).fill(404));
    const receipt = `${id}/payments/${payment.id}/attachment`;
    const codes = async (path: string) =>
      ((await call('get', path)).body as { message: string }).message;
    expect(await codes(`${PATH}/${receipt}`)).toBe('Attachment not found');
    expect(await codes(`${BANK_CREDITS}/${receipt}`)).toBe('Payment not found');
  });

  it('is a debt apart from the card, which sums them', async () => {
    const card = async () =>
      dataOf<CreditCardResponseDto>(await call('get', `${CARDS}/${cardId}`));
    const { id } = await add();
    await add({ amount: '600', firstPaymentDate: '2026-03-10' });
    const paid = await add();
    await service.payOff(ana.id, paid.id, { date: '2026-02-10' });

    expect(await card()).toMatchObject({
      balance: '0.00',
      availableCredit: '1000.00',
      statement: { amount: '0.00' },
      extraFinancings: {
        count: 2,
        remainingAmount: '1800.00',
        nextPaymentDate: '2026-02-25',
        nextPaymentAmount: '100.00',
      },
    });
    // Overdue: the first of one, and nothing of the other yet.
    await service.update(ana.id, id, { firstPaymentDate: '2026-01-15' });
    expect((await card()).extraFinancings).toMatchObject({
      nextPaymentDate: '2026-01-15',
      nextPaymentAmount: '200.00',
    });
  });

  it('subtracts each dollar once from the balance', async () => {
    const { id } = await add();
    await add({ affectsBalance: false });
    // 140.00 to the bank: 100.00 of the installment and 40.00 of a purchase.
    await call('post', '/api/v1/transactions', {
      type: 'expense',
      amount: '40',
      date: '2026-02-01',
      creditCardId: cardId,
    });
    await cards.addPayment(ana.id, cardId, {
      type: CardPaymentType.Other,
      amount: '40',
      date: '2026-02-15',
    });
    await service.addPayment(ana.id, id, PAYMENT);

    const february = () => monthTotals(app, ana.id, '2026-02');
    expect(await february()).toMatchObject({
      previousBalance: '1200.00',
      expense: '40.00',
      loansIn: '0.00',
      loansOut: '100.00',
      balance: '1060.00',
    });
    await service.payOff(ana.id, id, { date: '2026-02-15' });
    expect(await february()).toMatchObject({
      previousBalance: '0.00',
      balance: '-40.00',
    });
  });

  it('starts on its own date when there is no later one', async () => {
    const last = { date: '9999-12-20' };
    expect((await add(last)).firstPaymentDate).toBe(last.date);
  });

  it('hides them from other users, and their cards too', async () => {
    const { id } = await add();
    const theirs = await cards.create(luis.id, VISA);
    const as = (method: Method, path: string, body?: object) =>
      send(method, path, body, luisToken);
    const answers = [
      await as('get', `/${id}`),
      await as('patch', `/${id}`, { amount: '900' }),
      await as('delete', `/${id}`),
      await as('get', `/${id}/payments`),
      await as('post', `/${id}/payments`, PAYMENT),
      await as('post', `/${id}/payoff`, { date: '2026-02-15' }),
    ];
    expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(404));
    expect(dataOf<unknown[]>(await as('get', ''))).toEqual([]);

    const creditCardId = theirs.id;
    for (const response of [
      await send('post', '', { ...TERMS, creditCardId }),
      // This one gets to the foreign key.
      await send('post', '', {
        ...TERMS,
        creditCardId,
        firstPaymentDate: '2026-02-25',
      }),
      await send('patch', `/${id}`, { creditCardId }),
    ]) {
      expect(response).toMatchObject({
        status: 400,
        body: { error: { code: 'CREDIT_CARD_NOT_FOUND' } },
      });
    }
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const { id } = await add();
    await service.addPayment(ana.id, id, PAYMENT);
    await service.payOff(ana.id, id, { date: '2026-02-15' });
    await app
      .get(DataSource)
      .query(
        `UPDATE "bank_credit_payments" SET "created_at" = now() - INTERVAL '3 months'`,
      );
    const body = { ...TERMS, creditCardId: cardId };

    const answers = [
      [
        PATH,
        'post',
        'CREDIT_CARD_NOT_FOUND',
        await send('post', '', { ...body, creditCardId: UNKNOWN }),
      ],
      [
        PATH,
        'post',
        'INVALID_PAYMENT_DATE',
        await send('post', '', { ...body, firstPaymentDate: '2026-01-09' }),
      ],
      [
        `${PATH}/{id}`,
        'patch',
        'RECORD_LOCKED',
        await send('patch', `/${id}`, { amount: '5000' }),
      ],
      [
        `${PATH}/{id}`,
        'delete',
        'RECORD_LOCKED',
        await send('delete', `/${id}`),
      ],
      [`${PATH}/{id}`, 'get', 'NOT_FOUND', await send('get', '/not-a-uuid')],
      [
        `${CARDS}/{id}`,
        'delete',
        'CARD_HAS_EXTRA_FINANCINGS',
        await call('delete', `${CARDS}/${cardId}`),
      ],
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
