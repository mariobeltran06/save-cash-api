import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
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
import { ExtraFinancingsService } from '../src/extra-financings/extra-financings.service.js';
import {
  LoanDirection,
  LoanFrequency,
  LoanMovementType,
} from '../src/loans/loan-enums.js';
import { LoansService } from '../src/loans/loans.service.js';
import { PawnsService } from '../src/pawns/pawns.service.js';
import { RecurringFrequency } from '../src/recurring-transactions/recurring-enums.js';
import { RecurringTransactionsService } from '../src/recurring-transactions/recurring-transactions.service.js';
import { TaxDebtsService } from '../src/tax-debts/tax-debts.service.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import {
  UpcomingPaymentsDto,
  UpcomingPaymentType,
} from '../src/upcoming-payments/dto/upcoming-payments.dto.js';
import { User } from '../src/users/user.entity.js';

const PATH = '/api/v1/upcoming-payments';
const LOAN = {
  direction: LoanDirection.Borrowed,
  person: { firstName: 'Rosa', lastName: 'Pérez' },
  amount: '100',
  installmentAmount: '20',
  frequency: LoanFrequency.Monthly,
  date: '2025-12-01',
  firstPaymentDate: '2025-12-20',
};
const RENT = {
  type: TransactionType.Expense,
  name: 'Alquiler',
  amount: '250',
  frequency: RecurringFrequency.Monthly,
  startDate: '2026-02-03',
};

describe('Upcoming payments (e2e)', () => {
  let app: INestApplication<App>;
  let ana: User;
  let anaToken: string;

  const get = (query = '', token = anaToken): Promise<Response> =>
    request(app.getHttpServer())
      .get(PATH + query)
      .set('Authorization', `Bearer ${token}`);
  const list = async (query = '') => {
    const response = await get(query);
    expect(response.status).toBe(200);
    const { data, meta } =
      response.body as SuccessEnvelope<UpcomingPaymentsDto>;
    if (!data) throw new Error('No data');
    return { data, meta };
  };
  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    return [user, (await app.get(TokenService).issue(user.id)).accessToken];
  };
  const addCard = (initialBalance: string) =>
    app.get(CreditCardsService).create(ana.id, {
      bankId: 'banco-agricola',
      name: 'Visa Oro',
      creditLimit: '1500',
      interestRate: '36',
      minimumPaymentRate: '10',
      closingDay: 31,
      paymentDay: 25,
      initialBalance,
      date: '2026-01-31',
    });

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-02-03T12:00:00Z');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
    vi.useRealTimers();
  });

  it('puts all that has to be paid in one list, the overdue first', async () => {
    const loans = app.get(LoansService);
    const loan = await loans.create(ana.id, {
      ...LOAN,
      affectsBalance: false,
      description: 'Para la moto',
    });
    await loans.addMovement(ana.id, loan.id, {
      type: LoanMovementType.Payment,
      amount: '25',
      date: '2026-01-05',
    });
    // What others owe to the user isn't a payment.
    await loans.create(ana.id, { ...LOAN, direction: LoanDirection.Lent });
    const terms = { amount: '300', interestRate: '0', term: 3 };
    await app.get(BankCreditsService).create(ana.id, {
      ...terms,
      bankId: 'banco-agricola',
      insuranceAmount: '5',
      date: '2026-01-10',
      firstPaymentDate: '2026-02-03',
    });
    const card = await addCard('200');
    await addCard('0');
    await app.get(CreditCardsService).addPayment(ana.id, card.id, {
      type: CardPaymentType.Other,
      amount: '15',
      date: '2026-02-02',
    });
    await app.get(ExtraFinancingsService).create(ana.id, {
      ...terms,
      creditCardId: card.id,
      date: '2026-01-15',
    });
    await app.get(TaxDebtsService).create(ana.id, {
      amount: '1200',
      hasTaxAmnesty: true,
      installments: 12,
      date: '2026-02-01',
      firstPaymentDate: '2026-03-05',
    });
    await app.get(PawnsService).create(ana.id, {
      item: 'Laptop',
      amount: '100',
      interestRate: '10',
      date: '2026-02-01',
      dueDate: '2026-02-20',
    });
    const recurring = app.get(RecurringTransactionsService);
    const netflix = {
      ...RENT,
      name: 'Netflix',
      amount: '9.99',
      startDate: '2026-02-10',
    };
    // The rent of today is recorded before the answer.
    await recurring.create(ana.id, RENT);
    await recurring.create(ana.id, { ...netflix, creditCardId: card.id });
    await recurring.create(ana.id, {
      ...netflix,
      name: 'Salario',
      type: TransactionType.Income,
    });
    const paused = await recurring.create(ana.id, {
      ...netflix,
      name: 'Gimnasio',
    });
    await recurring.update(ana.id, paused.id, { isPaused: true });

    const { data, meta } = await list();
    expect(meta).toEqual({ limit: 20, nextCursor: null, hasMore: false });
    expect(
      data.payments.map(({ date, type, name, amount, daysLeft }) => [
        date,
        type,
        name,
        amount,
        daysLeft,
      ]),
    ).toEqual([
      ['2026-01-20', 'loan', 'Rosa Pérez', '15.00', -14],
      ['2026-02-03', 'bank_credit', 'Banco Agrícola', '105.00', 0],
      ['2026-02-10', 'recurring_expense', 'Netflix', '9.99', 7],
      ['2026-02-20', 'pawn', 'Laptop', '110.00', 17],
      ['2026-02-20', 'loan', 'Rosa Pérez', '20.00', 17],
      ['2026-02-25', 'credit_card', 'Visa Oro', '185.00', 22],
      ['2026-02-25', 'extra_financing', 'Visa Oro', '100.00', 22],
      ['2026-03-03', 'recurring_expense', 'Alquiler', '250.00', 28],
      ['2026-03-03', 'bank_credit', 'Banco Agrícola', '105.00', 28],
      ['2026-03-05', 'tax_debt', 'Hacienda', '100.00', 30],
    ]);
    expect(data).toMatchObject({
      until: '2026-03-05',
      total: '999.99',
      overdueTotal: '15.00',
      count: 10,
    });
    expect(data.payments[0]).toEqual({
      id: loan.id,
      type: 'loan',
      name: 'Rosa Pérez',
      description: 'Para la moto',
      date: '2026-01-20',
      daysLeft: -14,
      isOverdue: true,
      amount: '15.00',
      minimumAmount: null,
      isEstimated: false,
      creditCardId: null,
    });
    expect(data.payments[1]?.isOverdue).toBe(false);
    expect(data.payments[2]?.creditCardId).toBe(card.id);
    expect(
      data.payments.find(({ type }) => type === UpcomingPaymentType.CreditCard),
    ).toMatchObject({ id: card.id, minimumAmount: '5.00', isEstimated: false });

    // With fewer days, only the overdue one and the ones until tomorrow.
    expect((await list('?days=1')).data).toMatchObject({
      until: '2026-02-04',
      total: '120.00',
      count: 2,
    });
  });

  it('goes page by page, and only with what is from the user', async () => {
    const recurring = app.get(RecurringTransactionsService);
    const daily = {
      ...RENT,
      name: 'Pasaje',
      amount: '1',
      frequency: RecurringFrequency.Daily,
    };
    await recurring.create(ana.id, { ...daily, endDate: '2026-02-06' });
    const [luis] = await signUp('luis');
    await recurring.create(luis.id, daily);

    const first = await list('?days=10&limit=2');
    expect(first.data.payments.map(({ date }) => date)).toEqual([
      '2026-02-04',
      '2026-02-05',
    ]);
    const cursor = String(first.meta?.nextCursor);
    const second = await list(`?days=10&limit=2&cursor=${cursor}`);
    expect(second.data.payments.map(({ date }) => date)).toEqual([
      '2026-02-06',
    ]);
    expect(second.meta).toMatchObject({ nextCursor: null, hasMore: false });
    expect(second.data).toMatchObject({ total: '3.00', count: 3 });

    const other = await get(`?days=11&cursor=${cursor}`);
    expect(other.status).toBe(400);
    expect(other.body).toMatchObject({ error: { code: 'INVALID_CURSOR' } });
  });

  it('has nothing to pay without debts, and checks the request', async () => {
    expect((await list()).data).toEqual({
      until: '2026-03-05',
      total: '0.00',
      overdueTotal: '0.00',
      count: 0,
      payments: [],
    });
    const tooLong = await get('?days=366');
    expect(tooLong.status).toBe(400);
    expect(tooLong.body).toMatchObject({
      error: { details: ['days must not be greater than 365'] },
    });
    expect((await get('?days=0')).status).toBe(400);
    expect((await get('', 'x')).status).toBe(401);
  });
});
