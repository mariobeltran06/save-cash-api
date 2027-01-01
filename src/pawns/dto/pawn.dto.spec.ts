import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PawnPayment } from '../pawn-payment.entity.js';
import { PawnStatus } from '../pawn-status.js';
import { Pawn } from '../pawn.entity.js';
import { RedeemPawnDto, ReopenPawnDto } from './close-pawn.dto.js';
import { CreatePawnDto } from './create-pawn.dto.js';
import { PawnResponseDto } from './pawn-response.dto.js';
import { UpdatePawnDto } from './update-pawn.dto.js';

const VALID = {
  item: 'Laptop',
  amount: '200',
  date: '2026-01-10',
  dueDate: '2026-04-10',
};
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

describe('CreatePawnDto', () => {
  it.each([
    {},
    { pawnShop: 'Centro', interestRate: '10', description: 'Boleta 1' },
    { pawnShop: null, interestRate: null, description: null },
    { affectsBalance: false },
  ])('accepts %o', (change) => {
    expect(invalid(CreatePawnDto, { ...VALID, ...change })).toEqual([]);
  });

  it.each([
    ['item', ' '],
    ['amount', '0'],
    ['interestRate', '101'],
    ['date', '2026-02-30'],
    ['dueDate', undefined],
    ['affectsBalance', null],
    // Only its own routes change it.
    ['status', 'forfeited'],
  ])('rejects %s: %o', (field, value) => {
    expect(invalid(CreatePawnDto, { ...VALID, [field]: value })).toEqual([
      field,
    ]);
  });
});

it('keeps what is always needed in the other bodies', () => {
  expect(invalid(UpdatePawnDto, {})).toEqual([]);
  expect(invalid(UpdatePawnDto, { dueDate: null })).toEqual(['dueDate']);
  expect(invalid(RedeemPawnDto, {})).toEqual(['date']);
  expect(invalid(ReopenPawnDto, {})).toEqual([]);
  expect(invalid(ReopenPawnDto, { dueDate: null })).toEqual(['dueDate']);
});

describe('PawnResponseDto', () => {
  const amounts = (status: PawnStatus, paid: string, closedOn?: string) => {
    const pawn = Object.assign(new Pawn(), {
      ...VALID,
      amount: '200.00',
      interestRate: '10.00',
      status,
      closedOn: closedOn ?? null,
    });
    const payment = Object.assign(new PawnPayment(), {
      amount: paid,
      date: '2026-01-20',
    });
    const { interestAmount, paidAmount, remainingAmount, remainingPrincipal } =
      PawnResponseDto.from(pawn, [payment], '2026-02-11');
    return [interestAmount, paidAmount, remainingAmount, remainingPrincipal];
  };

  it('says what is left to get the item back, while it is active', () => {
    expect(amounts(PawnStatus.Active, '70.00')).toEqual([
      '35.00',
      '70.00',
      '165.00',
      '150.00',
    ]);
  });

  it('shows what the redemption really cost', () => {
    const redeemed = (paid: string) =>
      amounts(PawnStatus.Redeemed, paid, '2026-01-20');
    expect(redeemed('225.00')).toEqual(['25.00', '225.00', '0.00', '0.00']);
    expect(redeemed('190.00')).toEqual(['0.00', '190.00', '0.00', '0.00']);
  });

  it('owes nothing once it is forfeited', () => {
    expect(amounts(PawnStatus.Forfeited, '20.00', '2026-01-31')).toEqual([
      '20.00',
      '20.00',
      '0.00',
      '0.00',
    ]);
  });
});
