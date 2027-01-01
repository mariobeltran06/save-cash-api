import { RecurringFrequency } from '../recurring-transactions/recurring-enums.js';
import { TransactionType } from '../transactions/transaction-type.js';
import {
  averageOf,
  type ManualTransaction,
  monthsOfHistory,
  withoutPlanned,
} from './usual-amounts.js';

const { Expense, Income } = TransactionType;
const MONTHS = ['2026-10', '2026-11', '2026-12'];

const spent = (
  date: string,
  amount: string,
  changes: Partial<ManualTransaction> = {},
): ManualTransaction => ({
  date,
  amount,
  type: Expense,
  categoryId: 'food',
  description: null,
  ...changes,
});
const RENT = {
  type: Expense,
  name: 'Alquiler',
  amount: '300.00',
  categoryId: 'home',
  frequency: RecurringFrequency.Monthly,
  createdAt: new Date('2027-01-01T12:00:00Z'),
};

describe('monthsOfHistory', () => {
  it('takes the last 3 whole months, or the ones that there are', () => {
    expect(monthsOfHistory('2025-02-10', '2027-01')).toEqual(MONTHS);
    expect(monthsOfHistory('2026-11-20', '2027-01')).toEqual(MONTHS.slice(1));
    expect(monthsOfHistory('2027-01-01', '2027-01')).toEqual([]);
    expect(monthsOfHistory(null, '2027-01')).toEqual([]);
  });
});

describe('averageOf', () => {
  it('counts a month with nothing, and only that type', () => {
    const manual = [
      spent('2026-10-05', '100.00'),
      spent('2026-12-31', '100.01'),
      spent('2026-12-31', '900.00', { type: Income }),
      spent('2027-01-02', '500.00'),
    ];
    expect(averageOf(manual, Expense, MONTHS)).toBe(6667n);
    expect(averageOf(manual, Expense, [])).toBe(0n);
  });
});

describe('withoutPlanned', () => {
  it('leaves out what was recorded by hand before the plan', () => {
    const home = { categoryId: 'home' };
    const kept = [
      // Other amount, category, or after the plan was created.
      spent('2026-12-08', '30.00', home),
      spent('2026-12-09', '300.00'),
      spent('2027-01-03', '300.00', home),
      // The rent of that month is the closest one.
      spent('2026-12-10', '290.00', home),
    ];
    const planned = [
      spent('2026-11-05', '280.00', home),
      spent('2026-12-05', '300.00', home),
      spent('2026-10-05', '300.00', { description: ' alquiler' }),
    ];
    expect(withoutPlanned([...planned, ...kept], [RENT])).toEqual(kept);
  });
});
