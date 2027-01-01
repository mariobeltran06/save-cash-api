import { datesBetween, firstDateFrom } from './recurring-dates.js';
import { RecurringFrequency } from './recurring-enums.js';

const { Daily, Weekly, Biweekly, Monthly, Yearly } = RecurringFrequency;
const dates = (
  frequency: RecurringFrequency,
  startDate: string,
  endDate: string | null = null,
) => ({ frequency, startDate, endDate });

describe('firstDateFrom', () => {
  it.each([
    [Daily, '2026-01-10', '2026-03-01', '2026-03-01'],
    [Weekly, '2026-01-02', '2026-01-10', '2026-01-16'],
    [Biweekly, '2026-01-15', '2026-02-16', '2026-02-28'],
    [Monthly, '2026-01-31', '2026-02-01', '2026-02-28'],
    // It goes back to the 31st after a shorter month.
    [Monthly, '2026-01-31', '2026-03-01', '2026-03-31'],
    [Yearly, '2024-02-29', '2025-03-01', '2026-02-28'],
    [Yearly, '2024-02-29', '2027-03-01', '2028-02-29'],
    // The same day counts.
    [Monthly, '2026-01-05', '2026-02-05', '2026-02-05'],
    // Not before it starts.
    [Monthly, '2026-05-05', '2026-02-05', '2026-05-05'],
    [Daily, '1000-01-01', '2026-02-05', '2026-02-05'],
  ])('%s since %s, from %s: %s', (frequency, start, day, expected) => {
    expect(firstDateFrom(dates(frequency, start), day)).toBe(expected);
  });

  it('includes its end, and has nothing after it', () => {
    const rent = dates(Monthly, '2026-01-05', '2026-03-05');
    expect(firstDateFrom(rent, '2026-02-06')).toBe('2026-03-05');
    expect(firstDateFrom(rent, '2026-03-06')).toBeNull();
  });

  it('has nothing after year 9999', () => {
    expect(firstDateFrom(dates(Yearly, '9999-05-05'), '9999-06-01')).toBeNull();
  });
});

describe('datesBetween', () => {
  it('lists the dates of a period, until its end', () => {
    const salary = dates(Biweekly, '2026-01-15', '2026-02-28');
    expect(datesBetween(salary, '2026-01-31', '2026-02-15')).toEqual([
      '2026-01-31',
      '2026-02-15',
    ]);
    expect(datesBetween(salary, '2026-02-15', '2026-12-31')).toEqual([
      '2026-02-15',
      '2026-02-28',
    ]);
    expect(datesBetween(salary, '2026-02-15', '2026-02-14')).toEqual([]);
    expect(datesBetween(salary, null, '2026-12-31')).toEqual([]);
  });
});
