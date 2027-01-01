import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateBankAccountMovementDto } from './bank-account-movement.dto.js';
import {
  CreateBankAccountDto,
  UpdateBankAccountDto,
} from './bank-account.dto.js';

const BODY = {
  type: 'checking',
  bankId: 'banco-agricola',
  name: 'Planilla',
  date: '2026-01-05',
};
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

it.each([
  {},
  { type: 'simplified', lastFourDigits: '4321', description: null },
  { overdraftLimit: '200' },
  { overdraftLimit: null },
  { initialBalance: '0', countsInitialBalance: false },
])('accepts %o', (change) => {
  expect(invalid(CreateBankAccountDto, { ...BODY, ...change })).toEqual([]);
});

it.each([
  ['type', undefined],
  ['type', 'savings'],
  ['bankId', undefined],
  ['name', ' '],
  ['lastFourDigits', '4111111111111111'],
  ['initialBalance', null],
  ['initialBalance', '-1'],
  ['countsInitialBalance', null],
  ['countsInitialBalance', 'no'],
  ['overdraftLimit', '0'],
  ['overdraftLimit', '-5'],
  ['interestRate', '3'],
  ['date', '2026-02-30'],
])('rejects %s: %o', (field, value) => {
  const body = { ...BODY, [field]: value };
  expect(invalid(CreateBankAccountDto, body)).toEqual([field]);
});

it('changes only what is sent, but not to null', () => {
  expect(invalid(UpdateBankAccountDto, { status: 'closed' })).toEqual([]);
  expect(invalid(UpdateBankAccountDto, { type: null })).toEqual(['type']);
});

it.each([
  ['deposit', []],
  ['withdrawal', []],
  ['interest', ['type']],
])('a movement of type %s breaks %o', (type, fields) => {
  const body = { type, amount: '5', date: '2026-01-31' };
  expect(invalid(CreateBankAccountMovementDto, body)).toEqual(fields);
});
