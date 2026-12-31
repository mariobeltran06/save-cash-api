import { LoanFrequency } from './loan-enums.js';
import { installmentDate } from './loan-schedule.js';

const { Daily, Weekly, Biweekly, Monthly } = LoanFrequency;

describe('installmentDate', () => {
  it.each([
    [Daily, '2026-02-27', ['2026-02-27', '2026-02-28', '2026-03-01']],
    [Weekly, '2026-12-25', ['2026-12-25', '2027-01-01', '2027-01-08']],
    [Monthly, '2026-12-15', ['2026-12-15', '2027-01-15', '2027-02-15']],
    // It goes back to the 31st after a shorter month.
    [Monthly, '2026-01-31', ['2026-01-31', '2026-02-28', '2026-03-31']],
    [Biweekly, '2026-01-15', ['2026-01-15', '2026-01-31', '2026-02-15']],
    [Biweekly, '2026-02-28', ['2026-02-28', '2026-03-15', '2026-03-31']],
    [Biweekly, '2026-12-30', ['2026-12-30', '2027-01-15', '2027-01-30']],
    [Biweekly, '2026-01-05', ['2026-01-05', '2026-01-20', '2026-02-05']],
  ])('%s from %s', (frequency, first, dates) => {
    expect(dates.map((_, i) => installmentDate(first, frequency, i))).toEqual(
      dates,
    );
  });

  it.each([Daily, Weekly, Biweekly, Monthly])(
    'has no %s date after year 9999',
    (frequency) => {
      expect(installmentDate('2026-01-15', frequency, 1e6 * 10)).toBeNull();
      expect(installmentDate('2026-01-15', frequency, 1e12)).toBeNull();
    },
  );
});
