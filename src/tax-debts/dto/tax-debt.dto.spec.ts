import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { BankCredit } from '../../bank-credits/bank-credit.entity.js';
import { BankCreditPayment } from '../../bank-credits/bank-credit-payment.entity.js';
import {
  ExtraPaymentEffect,
  TermUnit,
} from '../../bank-credits/credit-enums.js';
import { settle } from '../../bank-credits/credit-ledger.js';
import { CreateTaxDebtDto } from './create-tax-debt.dto.js';
import { TaxDebtPaymentResponseDto } from './tax-debt-payment.dto.js';
import { TaxDebtResponseDto } from './tax-debt-response.dto.js';
import { CreateTaxRatesDto } from './tax-rates.dto.js';
import { UpdateTaxDebtDto } from './update-tax-debt.dto.js';

const VALID = {
  amount: '900',
  interestRate: '7.90',
  overdueInterestRate: '11.90',
  date: '2026-01-10',
  firstPaymentDate: '2026-02-10',
};
const invalid = (
  dto:
    | typeof CreateTaxDebtDto
    | typeof UpdateTaxDebtDto
    | typeof CreateTaxRatesDto,
  body: object,
) =>
  validateSync(plainToInstance<object, object>(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

it.each([
  {},
  { overdueAfterDays: 0 },
  { installments: 9, installmentAmount: '112.50' },
  { hasTaxAmnesty: true, interestRate: null, overdueInterestRate: null },
])('accepts %o', (change) => {
  expect(invalid(CreateTaxDebtDto, { ...VALID, ...change })).toEqual([]);
});

it.each([
  ['amount', undefined],
  ['amount', '0'],
  ['interestRate', '101'],
  ['overdueInterestRate', '-1'],
  ['hasTaxAmnesty', null],
  ['hasTaxAmnesty', 'true'],
  ['overdueAfterDays', -1],
  ['overdueAfterDays', null],
  ['overdueAfterDays', 1.5],
  ['installments', 0],
  ['installments', 121],
  ['installments', null],
  ['date', '2026-02-30'],
  ['firstPaymentDate', undefined],
  // Only a bank has these.
  ['bankId', 'bac'],
  ['insuranceAmount', '3'],
])('rejects %s: %o', (field, value) => {
  expect(invalid(CreateTaxDebtDto, { ...VALID, [field]: value })).toEqual([
    field,
  ]);
});

it('corrects any field', () => {
  expect(invalid(UpdateTaxDebtDto, {})).toEqual([]);
  expect(invalid(UpdateTaxDebtDto, { amount: null })).toEqual(['amount']);
});

it('needs both rates, and the day that they start', () => {
  const rates = {
    from: '2026-08-01',
    interestRate: '7.90',
    overdueInterestRate: '11.90',
  };
  expect(invalid(CreateTaxRatesDto, rates)).toEqual([]);
  expect(invalid(CreateTaxRatesDto, {})).toEqual(Object.keys(rates));
});

describe('TaxDebtResponseDto', () => {
  const debtWith = (change: Partial<BankCredit> = {}): BankCredit => {
    const debt = Object.assign(new BankCredit(), {
      amount: '1000.00',
      hasTaxAmnesty: false,
      interestRate: '7.30',
      overdueInterestRate: '14.60',
      overdueAfterDays: 60,
      rateChanges: [],
      lateInterestRate: '0.00',
      term: 1,
      termUnit: TermUnit.Months,
      installmentAmount: null,
      insuranceAmount: '0.00',
      extraPaymentEffect: ExtraPaymentEffect.ShorterTerm,
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
      ...change,
    });
    return Object.assign(debt, settle(debt, []));
  };

  it.each([
    // The days 60 and 61.
    ['2026-03-11', '7.30', '12.00'],
    ['2026-03-12', '14.60', '12.40'],
  ])('on %s charges %s %%', (day, currentInterestRate, interestAmount) => {
    expect(TaxDebtResponseDto.from(debtWith(), day)).toMatchObject({
      currentInterestRate,
      interestAmount,
    });
  });

  it('has no interest with an amnesty', () => {
    const debt = debtWith({
      hasTaxAmnesty: true,
      interestRate: '0.00',
      overdueInterestRate: null,
    });
    expect(TaxDebtResponseDto.from(debt, '2026-12-31')).toMatchObject({
      interestRate: null,
      currentInterestRate: null,
      remainingAmount: '1000.00',
    });
  });
});

it('answers a payment without the parts of a bank', () => {
  const payment = Object.assign(new BankCreditPayment(), {
    id: 'x',
    amount: '100.00',
    principalAmount: '0.00',
  });
  const answer = TaxDebtPaymentResponseDto.from(payment);
  expect(answer).toMatchObject({ id: 'x', amount: '100.00', attachment: null });
  expect(answer).not.toHaveProperty('principalAmount');
});
