import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListTransactionsQueryDto } from './list-transactions-query.dto.js';
import { SummaryQueryDto } from './summary-query.dto.js';

const invalid = (
  dto: typeof ListTransactionsQueryDto | typeof SummaryQueryDto,
  query: object,
) =>
  validateSync(plainToInstance<object, object>(dto, query)).map(
    ({ property }) => property,
  );

describe('SummaryQueryDto', () => {
  it.each(['2026-01', '2026-12', '1000-01', '9999-12'])(
    'accepts %s',
    (month) => {
      expect(invalid(SummaryQueryDto, { month })).toEqual([]);
    },
  );

  it.each([
    undefined,
    '',
    '2026',
    '2026-00',
    '2026-13',
    '2026-1',
    '2026-01-15',
    '0000-01',
    '2026-01\n',
    ['2026-01', '2026-02'],
  ])('rejects %j', (month) => {
    expect(invalid(SummaryQueryDto, { month })).toEqual(['month']);
  });
});

describe('ListTransactionsQueryDto', () => {
  it('accepts no filters, or all of them', () => {
    const filters = {
      type: 'expense',
      categoryId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      from: '2026-01-01',
      to: '2026-01-31',
    };
    expect(invalid(ListTransactionsQueryDto, {})).toEqual([]);
    expect(invalid(ListTransactionsQueryDto, filters)).toEqual([]);
  });

  it.each([
    ['type', 'gasto'],
    ['categoryId', 'comida'],
    ['from', 'ayer'],
    ['to', '2026-02-30'],
  ])('rejects %s: %j', (field, value) => {
    expect(invalid(ListTransactionsQueryDto, { [field]: value })).toEqual([
      field,
    ]);
  });
});
