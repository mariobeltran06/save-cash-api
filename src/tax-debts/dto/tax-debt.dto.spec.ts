import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateTaxDebtDto } from './create-tax-debt.dto.js';
import { UpdateTaxDebtDto } from './update-tax-debt.dto.js';

const VALID = {
  amount: '900',
  interestRate: '7.90',
  overdueInterestRate: '11.90',
  date: '2026-01-10',
  firstPaymentDate: '2026-02-10',
};
const invalid = (
  dto: typeof CreateTaxDebtDto | typeof UpdateTaxDebtDto,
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
