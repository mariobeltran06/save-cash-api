import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateTransactionDto } from './create-transaction.dto.js';
import { UpdateTransactionDto } from './update-transaction.dto.js';

const VALID = { type: 'expense', amount: '25.50', date: '2026-01-15' };

const invalid = (
  dto: typeof CreateTransactionDto | typeof UpdateTransactionDto,
  body: object,
) =>
  validateSync(plainToInstance<object, object>(dto, body)).map(
    ({ property }) => property,
  );

describe('CreateTransactionDto', () => {
  it.each([
    {},
    { type: 'income' },
    { amount: '0.01' },
    { amount: '9999999999.99' },
    { amount: '5' },
    { date: '2028-02-29' },
    { description: ' Café ' },
    { description: null },
    { categoryId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' },
    { categoryId: null },
    { remittanceSender: 'Tía Rosa', remittanceCountry: ' us ' },
    { remittanceSender: null, remittanceCountry: null },
  ])('accepts %o', (change) => {
    expect(invalid(CreateTransactionDto, { ...VALID, ...change })).toEqual([]);
  });

  it.each([
    ['type', 'gasto'],
    ['type', undefined],
    ['amount', 25.5],
    ['amount', '0.00'],
    ['amount', '-1'],
    ['amount', '1.005'],
    ['amount', '1,50'],
    ['amount', '1e3'],
    ['amount', '10000000000'],
    ['amount', undefined],
    ['date', '2026-02-29'],
    ['date', '2026-01-15T10:00:00Z'],
    ['date', '0000-01-01'],
    ['date', undefined],
    ['categoryId', 'comida'],
    ['remittanceSender', ' '],
    ['remittanceCountry', 'Estados Unidos'],
    ['remittanceCountry', 'ZZ'],
    ['remittanceChannel', 'a'.repeat(101)],
    ['description', '  '],
    ['description', 'a'.repeat(201)],
    ['description', 'nul\u0000'],
  ])('rejects %s = %j', (property, value) => {
    expect(
      invalid(CreateTransactionDto, { ...VALID, [property]: value }),
    ).toEqual([property]);
  });
});

describe('UpdateTransactionDto', () => {
  it('needs no field, and null clears the description and the category', () => {
    expect(invalid(UpdateTransactionDto, {})).toEqual([]);
    const cleared = { description: null, categoryId: null };
    expect(invalid(UpdateTransactionDto, cleared)).toEqual([]);
  });

  it.each(['type', 'amount', 'date'])('rejects null as %s', (property) => {
    expect(invalid(UpdateTransactionDto, { [property]: null })).toEqual([
      property,
    ]);
  });
});
