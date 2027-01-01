import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DepositTermUnit, InterestPayment } from '../deposit-enums.js';
import { TermDeposit } from '../term-deposit.entity.js';
import { CreateTermDepositDto } from './create-term-deposit.dto.js';
import { RenewTermDepositDto } from './renew-term-deposit.dto.js';
import { TermDepositResponseDto } from './term-deposit-response.dto.js';
import { TermDepositsSummaryDto } from './term-deposits-summary.dto.js';
import { UpdateTermDepositDto } from './update-term-deposit.dto.js';
import { WithdrawTermDepositDto } from './withdraw-term-deposit.dto.js';

const BODY = {
  bankId: 'banco-agricola',
  amount: '1000',
  interestRate: '5',
  term: 180,
  date: '2026-01-10',
};
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

const depositOf = (change: Partial<TermDeposit>): TermDeposit =>
  Object.assign(new TermDeposit(), {
    bankId: 'banco-agricola',
    bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
    amount: '1000.00',
    interestRate: '5.00',
    interestPayment: InterestPayment.AtMaturity,
    term: 180,
    termUnit: DepositTermUnit.Days,
    date: '2026-01-10',
    dueDate: '2026-07-09',
    withdrawnOn: null,
    withdrawnAmount: null,
    ...change,
  });

it.each([
  {},
  { interestPayment: 'monthly', termUnit: 'months', isPreexisting: true },
  { description: null },
])('accepts %o', (change) => {
  expect(invalid(CreateTermDepositDto, { ...BODY, ...change })).toEqual([]);
});

it.each([
  ['bankId', undefined],
  ['amount', '0'],
  ['amount', 1000],
  ['interestRate', null],
  ['interestPayment', null],
  ['term', 0],
  ['term', 1.5],
  ['term', 3651],
  ['termUnit', 'weeks'],
  ['date', '2026-02-30'],
  ['isPreexisting', 'true'],
  ['dueDate', '2026-07-09'],
])('rejects %s: %s', (field, value) => {
  const body = { ...BODY, [field]: value };
  expect(invalid(CreateTermDepositDto, body)).toEqual([field]);
});

it('changes some fields, but only the description can be null', () => {
  expect(invalid(UpdateTermDepositDto, { description: null })).toEqual([]);
  expect(invalid(UpdateTermDepositDto, { amount: null })).toEqual(['amount']);
});

it('withdraws with or without the amount', () => {
  const date = '2026-07-09';
  expect(invalid(WithdrawTermDepositDto, { date })).toEqual([]);
  expect(invalid(WithdrawTermDepositDto, { amount: '0' })).toEqual([
    'date',
    'amount',
  ]);
});

it.each([
  [{}, []],
  [{ receivedAmount: null, description: null, term: 90 }, []],
  [{ date: null }, ['date']],
  [{ amount: null }, ['amount']],
  [{ term: null }, ['term']],
  [{ bankId: 'banco-agricola' }, ['bankId']],
])('renews with %o', (body, fields) => {
  expect(invalid(RenewTermDepositDto, body)).toEqual(fields);
});

it('says what is left and what it earns', () => {
  const monthly = depositOf({ interestPayment: InterestPayment.Monthly });
  expect(
    TermDepositResponseDto.from(depositOf({}), '2026-07-01'),
  ).toMatchObject({
    daysLeft: 8,
    estimatedMonthlyInterest: null,
    maturityAmount: '1024.66',
  });
  expect(TermDepositResponseDto.from(monthly, '2026-08-01')).toMatchObject({
    daysLeft: 0,
    estimatedMonthlyInterest: '4.17',
    maturityAmount: '1000.00',
  });
  expect(
    TermDepositResponseDto.from(
      depositOf({ withdrawnOn: '2026-07-09' }),
      '2026-08-01',
    ).daysLeft,
  ).toBeNull();
});

it('adds up each bank, from the most to the least', () => {
  const cuscatlan = { id: 'banco-cuscatlan', name: 'Banco Cuscatlán' };
  expect(
    TermDepositsSummaryDto.from(
      [
        depositOf({}),
        depositOf({ bankId: cuscatlan.id, bank: cuscatlan as never }),
        depositOf({ bankId: cuscatlan.id, bank: cuscatlan as never }),
      ],
      { limit: 20 },
    ).data,
  ).toEqual({
    total: '3000.00',
    estimatedInterest: '73.98',
    banks: [
      { bank: cuscatlan, amount: '2000.00', estimatedInterest: '49.32' },
      {
        bank: { id: 'banco-agricola', name: 'Banco Agrícola' },
        amount: '1000.00',
        estimatedInterest: '24.66',
      },
    ],
  });
  expect(TermDepositsSummaryDto.from([], { limit: 20 }).data).toEqual({
    total: '0.00',
    estimatedInterest: '0.00',
    banks: [],
  });
});
