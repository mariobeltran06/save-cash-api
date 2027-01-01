import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateRecurringTransactionDto } from './create-recurring-transaction.dto.js';
import { UpdateRecurringTransactionDto } from './update-recurring-transaction.dto.js';

const RENT = {
  type: 'expense',
  name: 'Alquiler',
  amount: '350',
  frequency: 'monthly',
  startDate: '2026-01-05',
};
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

describe('CreateRecurringTransactionDto', () => {
  it.each([
    {},
    { endDate: '2026-12-05', frequency: 'yearly' },
    { endDate: null, categoryId: null, creditCardId: null },
    { savingsAccountId: null, bankAccountId: null },
  ])('accepts %o', (change) => {
    const body = { ...RENT, ...change };
    expect(invalid(CreateRecurringTransactionDto, body)).toEqual([]);
  });

  it.each([
    ['type', 'other'],
    ['name', ' '],
    ['name', 'x'.repeat(101)],
    ['amount', '0'],
    ['frequency', 'hourly'],
    ['startDate', '2026-02-30'],
    ['endDate', 'never'],
    ['categoryId', 'x'],
    ['bankAccountId', 'x'],
    ['isPaused', true],
  ])('rejects %s: %s', (field, value) => {
    const body = { ...RENT, [field]: value };
    expect(invalid(CreateRecurringTransactionDto, body)).toEqual([field]);
  });
});

describe('UpdateRecurringTransactionDto', () => {
  it.each([{}, { isPaused: true }, { endDate: null }, { amount: '400' }])(
    'accepts %o',
    (body) => {
      expect(invalid(UpdateRecurringTransactionDto, body)).toEqual([]);
    },
  );

  it.each([
    ['type', 'income'],
    ['isPaused', null],
    ['isPaused', 'yes'],
    ['amount', null],
    ['startDate', null],
  ])('rejects %s: %s', (field, value) => {
    expect(invalid(UpdateRecurringTransactionDto, { [field]: value })).toEqual([
      field,
    ]);
  });
});
