import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateSavingsAccountDto } from './create-savings-account.dto.js';
import { CreateSavingsMovementDto } from './create-savings-movement.dto.js';
import { CreateSavingsGoalDto } from './create-savings-goal.dto.js';
import { UpdateSavingsAccountDto } from './update-savings-account.dto.js';
import { UpdateSavingsGoalDto } from './update-savings-goal.dto.js';

const ACCOUNT = {
  bankId: 'banco-agricola',
  name: 'Emergencias',
  date: '2026-01-05',
};
const invalid = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map(({ property }) => property);

describe('CreateSavingsAccountDto', () => {
  it.each([
    {},
    { lastFourDigits: '4321', initialBalance: '0', description: 'Casa' },
    { interestRate: '0.25', interestPeriod: 'yearly' },
    { lastFourDigits: null, interestRate: null },
  ])('accepts %o', (change) => {
    expect(invalid(CreateSavingsAccountDto, { ...ACCOUNT, ...change })).toEqual(
      [],
    );
  });

  it.each([
    ['bankId', undefined],
    ['name', ' '],
    ['lastFourDigits', '12345678'],
    ['initialBalance', '-1'],
    ['initialBalance', null],
    ['interestRate', '101'],
    ['interestPeriod', 'daily'],
    ['date', '2026-02-30'],
    // A new one is always active.
    ['status', 'closed'],
  ])('rejects %s: %o', (field, value) => {
    expect(
      invalid(CreateSavingsAccountDto, { ...ACCOUNT, [field]: value }),
    ).toEqual([field]);
  });
});

it('checks the changes and the movements', () => {
  expect(invalid(UpdateSavingsAccountDto, { status: 'closed' })).toEqual([]);
  expect(invalid(UpdateSavingsAccountDto, { status: null })).toEqual([
    'status',
  ]);
  expect(invalid(UpdateSavingsAccountDto, { name: null })).toEqual(['name']);
  const movement = { type: 'deposit', amount: '5', date: '2026-01-05' };
  expect(invalid(CreateSavingsMovementDto, movement)).toEqual([]);
  expect(
    invalid(CreateSavingsMovementDto, { ...movement, type: 'x', amount: '-5' }),
  ).toEqual(['type', 'amount']);
});

it('checks the goals', () => {
  const goal = { name: 'Viaje', amount: '600' };
  expect(invalid(CreateSavingsGoalDto, goal)).toEqual([]);
  expect(invalid(CreateSavingsGoalDto, { ...goal, targetDate: null })).toEqual(
    [],
  );
  expect(
    invalid(CreateSavingsGoalDto, {
      name: ' ',
      amount: '0',
      targetDate: '2026-02-30',
    }),
  ).toEqual(['name', 'amount', 'targetDate']);
  // A new one is always active.
  expect(
    invalid(CreateSavingsGoalDto, { ...goal, status: 'completed' }),
  ).toEqual(['status']);
  expect(invalid(UpdateSavingsGoalDto, { status: 'completed' })).toEqual([]);
  expect(invalid(UpdateSavingsGoalDto, { status: null, amount: null })).toEqual(
    expect.arrayContaining(['status', 'amount']),
  );
});
