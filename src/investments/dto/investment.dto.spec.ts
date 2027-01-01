import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CreateContributionDto,
  CreateWithdrawalDto,
} from './create-investment-movement.dto.js';
import { CreateInvestmentDto } from './create-investment.dto.js';
import { UpdateInvestmentDto } from './update-investment.dto.js';

const date = '2026-01-10';
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

it.each([
  [{}, []],
  [{ isPreexisting: true, description: null }, []],
  [{ name: ' ' }, ['name']],
  [{ amount: '0' }, ['amount']],
  [{ date: '2026-02-30' }, ['date']],
  [{ isPreexisting: null }, ['isPreexisting']],
  [{ savingsAccountId: 'x' }, ['savingsAccountId']],
])('registers with %o', (change, fields) => {
  const body = { name: 'Fondo', amount: '1000', date, ...change };
  expect(invalid(CreateInvestmentDto, body)).toEqual(fields);
});

it('changes some fields, but only the optional ones can be null', () => {
  expect(invalid(UpdateInvestmentDto, { description: null })).toEqual([]);
  expect(invalid(UpdateInvestmentDto, { name: null })).toEqual(['name']);
});

it('adds more than zero', () => {
  expect(invalid(CreateContributionDto, { amount: '5.5', date })).toEqual([]);
  expect(invalid(CreateContributionDto, { amount: '0', date })).toEqual([
    'amount',
  ]);
});

it.each([
  [{ totalValue: '1200' }, []],
  [{ totalValue: '0', amount: null }, []],
  [{ totalValue: '1200', amount: '0' }, ['amount']],
  [{ amount: '5' }, ['totalValue']],
  [{ totalValue: '-1' }, ['totalValue']],
])('withdraws with %o', (body, fields) => {
  expect(invalid(CreateWithdrawalDto, { ...body, date })).toEqual(fields);
});
