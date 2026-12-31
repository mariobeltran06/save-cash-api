import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateExtraFinancingDto } from './create-extra-financing.dto.js';
import { UpdateExtraFinancingDto } from './update-extra-financing.dto.js';

const VALID = {
  creditCardId: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  amount: '1000',
  interestRate: '18',
  term: 24,
  date: '2026-01-10',
};
const invalid = (
  dto: typeof CreateExtraFinancingDto | typeof UpdateExtraFinancingDto,
  body: object,
) =>
  validateSync(plainToInstance<object, object>(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

describe('CreateExtraFinancingDto', () => {
  it.each([
    {},
    { firstPaymentDate: '2026-02-25' },
    { insuranceAmount: '2.83' },
  ])('accepts %o', (change) => {
    expect(invalid(CreateExtraFinancingDto, { ...VALID, ...change })).toEqual(
      [],
    );
  });

  it.each([
    ['creditCardId', undefined],
    ['creditCardId', 'x'],
    ['firstPaymentDate', null],
    ['firstPaymentDate', '2026-02-30'],
    // It's the one of the card.
    ['bankId', 'bac'],
  ])('rejects %s: %o', (field, value) => {
    expect(
      invalid(CreateExtraFinancingDto, { ...VALID, [field]: value }),
    ).toEqual([field]);
  });
});

it('corrects any field, but cannot leave it without a card', () => {
  expect(invalid(UpdateExtraFinancingDto, {})).toEqual([]);
  expect(invalid(UpdateExtraFinancingDto, { creditCardId: null })).toEqual([
    'creditCardId',
  ]);
});
