import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { CardSums } from '../card-statement.js';
import { CreditCard } from '../credit-card.entity.js';
import { CreateCardPaymentDto } from './create-card-payment.dto.js';
import { CreateCreditCardDto } from './create-credit-card.dto.js';
import { CreditCardResponseDto } from './credit-card-response.dto.js';
import { UpdateCreditCardDto } from './update-credit-card.dto.js';

const VALID = {
  bankId: 'bac',
  name: 'Visa Oro',
  creditLimit: '1000',
  interestRate: '36.5',
  closingDay: 5,
  paymentDay: 25,
  date: '2026-01-05',
};
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance<object, object>(dto, body)).map(
    ({ property }) => property,
  );

describe('CreateCreditCardDto', () => {
  it.each([
    {},
    { lastFourDigits: '0021', insuranceFrequency: 'yearly' },
    { lastFourDigits: null, overdraftRate: null, lateInterestRate: null },
  ])('accepts %o', (change) => {
    expect(invalid(CreateCreditCardDto, { ...VALID, ...change })).toEqual([]);
  });

  it.each([
    ['name', ' '],
    // Never the full number.
    ['lastFourDigits', '4111111111111111'],
    ['lastFourDigits', 4321],
    ['creditLimit', '0'],
    ['interestRate', undefined],
    ['closingDay', 0],
    ['paymentDay', 32],
    ['insuranceFrequency', 'weekly'],
    ['initialBalance', '-1'],
    ['status', null],
  ])('rejects %s: %o', (field, value) => {
    expect(invalid(CreateCreditCardDto, { ...VALID, [field]: value })).toEqual([
      field,
    ]);
  });

  it('can be sent in part, but only the optional ones can be null', () => {
    expect(invalid(UpdateCreditCardDto, { overdraftRate: null })).toEqual([]);
    expect(invalid(UpdateCreditCardDto, { interestRate: null })).toEqual([
      'interestRate',
    ]);
  });
});

it('takes a payment with no amount', () => {
  const body = { type: 'minimum', date: '2026-02-10' };
  expect(invalid(CreateCardPaymentDto, body)).toEqual([]);
  expect(invalid(CreateCardPaymentDto, { ...body, type: 'x' })).toEqual([
    'type',
  ]);
});

describe('CreditCardResponseDto', () => {
  const respond = (
    sums: Partial<CardSums>,
    day: string,
    change: Partial<CreditCard> = {},
  ) =>
    CreditCardResponseDto.from(
      Object.assign(new CreditCard(), {
        bank: { id: 'bac', name: 'BAC', type: 'bank' },
        creditLimit: '1000.00',
        interestRate: '36.50',
        lateInterestRate: '7.30',
        overdraftRate: '5.00',
        overdraftAmount: null,
        minimumPaymentRate: '5.00',
        closingDay: 5,
        paymentDay: 25,
        ...change,
      }),
      {
        balance: '500.00',
        statementBalance: '500.00',
        paidSince: '0.00',
        cashback: '0.00',
        points: '0.00',
        miles: '0.00',
        ...sums,
      },
      [],
      day,
    );

  it('asks for the statement, with no charges until the due date is over', () => {
    expect(respond({ paidSince: '10.00' }, '2026-02-25')).toMatchObject({
      availableCredit: '500.00',
      statement: {
        closingDate: '2026-02-05',
        dueDate: '2026-02-25',
        amount: '500.00',
        remainingAmount: '490.00',
        remainingMinimum: '15.00',
        isOverdue: false,
      },
      estimatedCharges: {
        interest: '0.00',
        lateInterest: '0.00',
        overdraft: '0.00',
      },
    });
  });

  it('estimates the charges once it is late', () => {
    // 500 at 0.1 % for 23 days, and 25 at 0.02 % for 3.
    expect(respond({}, '2026-02-28')).toMatchObject({
      statement: { isOverdue: true },
      estimatedCharges: { interest: '11.50', lateInterest: '0.02' },
    });
    // The minimum is enough to not be late, but not for the interest.
    expect(respond({ paidSince: '25.00' }, '2026-02-28')).toMatchObject({
      statement: { isOverdue: false, remainingMinimum: '0.00' },
      estimatedCharges: { interest: '10.93', lateInterest: '0.00' },
    });
    // Without a minimum, all of it has to be paid.
    const noMinimum = { minimumPaymentRate: null, lateInterestRate: null };
    expect(
      respond({ paidSince: '25.00' }, '2026-02-28', noMinimum),
    ).toMatchObject({
      statement: { isOverdue: true, remainingMinimum: null },
      estimatedCharges: { lateInterest: '0.00' },
    });
  });

  it('charges for going over the limit, by a rate or an amount', () => {
    const over = { balance: '1100.00' };
    const fixed = { overdraftRate: null, overdraftAmount: '25.00' };
    expect(respond(over, '2026-02-10')).toMatchObject({
      availableCredit: '0.00',
      estimatedCharges: { overdraft: '5.00' },
    });
    expect(respond(over, '2026-02-10', fixed)).toMatchObject({
      estimatedCharges: { overdraft: '25.00' },
    });
    expect(respond({}, '2026-02-10', fixed)).toMatchObject({
      estimatedCharges: { overdraft: '0.00' },
    });
  });

  it('takes a balance in favour', () => {
    expect(
      respond({ balance: '-0.50', statementBalance: '-0.50' }, '2026-02-28'),
    ).toMatchObject({
      balance: '-0.50',
      availableCredit: '1000.50',
      statement: { amount: '0.00', isOverdue: false },
    });
  });
});
