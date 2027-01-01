import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { BankCredit } from '../bank-credit.entity.js';
import { ExtraPaymentEffect, TermUnit } from '../credit-enums.js';
import { settle } from '../credit-ledger.js';
import {
  AmortizationResponseDto,
  AmortizationView,
} from './amortization.dto.js';
import { BankCreditResponseDto } from './bank-credit-response.dto.js';
import { CreateBankCreditDto } from './create-bank-credit.dto.js';
import { CreateCreditPaymentDto } from './create-credit-payment.dto.js';
import { UpdateBankCreditDto } from './update-bank-credit.dto.js';

const VALID = {
  bankId: 'bac',
  amount: '5000',
  interestRate: '12',
  term: 36,
  date: '2026-01-10',
  firstPaymentDate: '2026-02-10',
};
const invalid = (
  dto:
    | typeof CreateBankCreditDto
    | typeof UpdateBankCreditDto
    | typeof CreateCreditPaymentDto,
  body: object,
) =>
  validateSync(plainToInstance<object, object>(dto, body)).map(
    ({ property }) => property,
  );

describe('CreateBankCreditDto', () => {
  it.each([
    {},
    { term: 3, termUnit: 'years' },
    { installmentAmount: null, insuranceAmount: '0', lateInterestRate: '0' },
    { principalPaymentDays: [] },
    { principalPaymentDays: [1, 31], extraPaymentEffect: 'lower_installment' },
  ])('accepts %o', (change) => {
    expect(invalid(CreateBankCreditDto, { ...VALID, ...change })).toEqual([]);
  });

  it.each([
    ['bankId', 5],
    ['interestRate', '101'],
    ['lateInterestRate', null],
    ['term', 0],
    ['term', 1.5],
    ['term', 481],
    ['termUnit', 'weeks'],
    ['installmentAmount', '0'],
    ['insuranceAmount', '-1'],
    ['principalPaymentDays', 15],
    ['principalPaymentDays', [0]],
    ['principalPaymentDays', [32]],
    ['principalPaymentDays', [15, 15]],
    ['extraPaymentEffect', null],
  ])('rejects %s: %o', (field, value) => {
    expect(invalid(CreateBankCreditDto, { ...VALID, [field]: value })).toEqual([
      field,
    ]);
  });

  it('can be sent in part, but only the optional ones can be null', () => {
    expect(invalid(UpdateBankCreditDto, { installmentAmount: null })).toEqual(
      [],
    );
    expect(invalid(UpdateBankCreditDto, { term: null })).toEqual(['term']);
  });
});

describe('CreateCreditPaymentDto', () => {
  it('takes the parts of the payment, even zero', () => {
    const body = { amount: '50', date: '2026-02-10' };
    const zero = {
      principalAmount: '0',
      insuranceAmount: '0',
      lateInterestAmount: '0',
    };
    expect(invalid(CreateCreditPaymentDto, { ...body, ...zero })).toEqual([]);
    expect(invalid(CreateCreditPaymentDto, { ...body, amount: '0' })).toEqual([
      'amount',
    ]);
  });
});

const creditWith = (amount?: string): BankCredit => {
  const credit = Object.assign(new BankCredit(), {
    bank: { id: 'bac', name: 'BAC', type: 'bank' },
    amount: '5000.00',
    interestRate: '12.00',
    lateInterestRate: '5.00',
    term: 3,
    termUnit: TermUnit.Years,
    installmentAmount: null,
    insuranceAmount: '3.00',
    extraPaymentEffect: ExtraPaymentEffect.ShorterTerm,
    date: '2026-01-10',
    firstPaymentDate: '2026-02-10',
  });
  const payment = {
    amount: amount ?? '',
    date: '2026-02-10',
    principalAmount: '0.00',
    insuranceAmount: '3.00',
    lateInterestAmount: null,
  };
  return Object.assign(credit, settle(credit, amount ? [payment] : []));
};

describe('BankCreditResponseDto', () => {
  it('asks for all the overdue installments and their late interest', () => {
    expect(
      BankCreditResponseDto.from(creditWith(), '2026-03-15'),
    ).toMatchObject({
      status: 'pending',
      nextPaymentDate: '2026-02-10',
      // Two of 169.05 and 0.60.
      nextPaymentAmount: '338.70',
      overdueInstallments: 2,
    });
  });

  it('counts the installment of today as due, but not as overdue', () => {
    const credit = creditWith('169.05');
    expect(BankCreditResponseDto.from(credit, '2026-03-10')).toMatchObject({
      nextPaymentDate: '2026-03-10',
      nextPaymentAmount: '169.05',
      overdueInstallments: 0,
    });
  });

  it('asks for nothing once it is paid', () => {
    const credit = creditWith('5053.96');
    expect(BankCreditResponseDto.from(credit, '2026-03-10')).toMatchObject({
      status: 'paid',
      nextPaymentDate: null,
      nextPaymentAmount: null,
      lastPaymentDate: null,
    });
  });
});

describe('AmortizationResponseDto', () => {
  it.each([
    [AmortizationView.Original, 36, '977.47'],
    [AmortizationView.Remaining, 35, '926.51'],
  ])('adds up the %s table', (view, length, totalInterest) => {
    const credit = creditWith('169.05');
    const query = { view, limit: 100 };
    const { data } = AmortizationResponseDto.from(credit, query, '2026-02-11');
    expect(data.installments).toHaveLength(length);
    expect(data.totalInterest).toBe(totalInterest);
  });
});
