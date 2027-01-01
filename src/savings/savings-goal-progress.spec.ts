import { InterestPeriod } from '../loans/loan-enums.js';
import { AccountMoney, progressOf } from './savings-goal-progress.js';

const DAY = '2026-02-15';
const goalOf = (
  targetDate: string | null,
  completedAt: Date | null = null,
) => ({
  id: 'goal',
  amount: '1000.00',
  targetDate,
  completedAt,
});
const moneyOf = ({
  before = '0.00',
  date = '2025-01-01',
  interestRate = null,
  interestPeriod = null,
  ...change
}: Partial<AccountMoney & AccountMoney['account']> & {
  before?: string;
} = {}): AccountMoney => ({
  account: { date, interestRate, interestPeriod },
  balance: '300.00',
  recentlySaved: '0.00',
  takenBefore: new Map([['goal', before]]),
  ...change,
});

it.each([
  ['0.00', '0.00', '0.00', '1000.00', 0],
  ['333.33', '0.00', '333.33', '666.67', 33],
  // Almost there isn't there.
  ['999.99', '0.00', '999.99', '0.01', 99],
  ['5000.00', '0.00', '1000.00', '0.00', 100],
  ['500.00', '200.00', '300.00', '700.00', 30],
  ['500.00', '600.00', '0.00', '1000.00', 0],
])(
  'with %s in the account and %s for other goals, has %s',
  (balance, before, savedAmount, remainingAmount, progress) => {
    const money = moneyOf({ balance, before });
    expect(progressOf(goalOf(null), money, DAY)).toEqual({
      savedAmount,
      remainingAmount,
      progress,
      monthlyAmount: null,
      projectedBalance: null,
      isOnTrack: null,
    });
  },
);

it.each([
  [null, null],
  ['2026-02-14', null],
  ['2026-02-15', '700.00'],
  ['2026-03-15', '700.00'],
  ['2026-03-16', '350.00'],
  // Rounded up, so that the last month isn't a cent short.
  ['2026-05-15', '233.34'],
  ['2027-02-15', '58.34'],
])('to have 700.00 more by %s, saves %s each month', (date, monthlyAmount) => {
  expect(progressOf(goalOf(date), moneyOf(), DAY)).toMatchObject({
    monthlyAmount,
  });
});

const yearly = { interestRate: '12.00', interestPeriod: InterestPeriod.Yearly };
it.each([
  ['only what it has', {}, '300.00', false],
  ['100.00 each month', { recentlySaved: '300.00' }, '1500.00', true],
  [
    'not enough for the goal before it too',
    { recentlySaved: '300.00', before: '500.01' },
    '1500.00',
    false,
  ],
  // Two months of history: 150.00 each month.
  [
    'the pace of a new account',
    { recentlySaved: '300.00', date: '2026-01-05' },
    '2100.00',
    true,
  ],
  ['1 % each month', yearly, '338.05', false],
  ['both', { ...yearly, recentlySaved: '300.00' }, '1606.30', true],
  [
    'a monthly rate',
    { interestRate: '1.00', interestPeriod: InterestPeriod.Monthly },
    '338.05',
    false,
  ],
  ['never less than zero', { recentlySaved: '-300.00' }, '0.00', false],
])('projects a year: %s', (_, change, projectedBalance, isOnTrack) => {
  expect(progressOf(goalOf('2027-02-15'), moneyOf(change), DAY)).toMatchObject({
    projectedBalance,
    isOnTrack,
  });
});

it('projects nothing when the number makes no sense', () => {
  const money = moneyOf({
    interestRate: '100.00',
    interestPeriod: InterestPeriod.Monthly,
  });
  expect(progressOf(goalOf('9999-12-31'), money, DAY)).toMatchObject({
    projectedBalance: null,
    isOnTrack: null,
  });
});

it('asks for nothing more once it is completed', () => {
  const goal = goalOf('2026-12-31', new Date());
  expect(progressOf(goal, moneyOf({ balance: '0.00' }), DAY)).toEqual({
    savedAmount: '1000.00',
    remainingAmount: '0.00',
    progress: 100,
    monthlyAmount: null,
    projectedBalance: null,
    isOnTrack: null,
  });
});

it('fills first a goal that no other one comes before', () => {
  const money = { ...moneyOf(), takenBefore: new Map<string, string>() };
  expect(progressOf(goalOf(null), money, DAY).savedAmount).toBe('300.00');
});
