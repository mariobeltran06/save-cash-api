import { LoanFrequency } from './loan-enums.js';

const LAST_DAY = 31;

/**
 * The day (`YYYY-MM-DD`) of the installment number `index`, where 0 is the one
 * of `first`. A month without that day uses its last one. Null after year 9999.
 */
export function installmentDate(
  first: string,
  frequency: LoanFrequency,
  index: number,
): string | null {
  const [year = 0, month = 0, day = 0] = first.split('-').map(Number);
  let date: Date;
  switch (frequency) {
    case LoanFrequency.Daily:
      date = new Date(Date.UTC(year, month - 1, day + index));
      break;
    case LoanFrequency.Weekly:
      date = new Date(Date.UTC(year, month - 1, day + 7 * index));
      break;
    case LoanFrequency.Biweekly: {
      const days = biweeklyDays(year, month, day);
      const position = index + (day > days[0] ? 1 : 0);
      date = dayOfMonth(
        year,
        month + Math.floor(position / 2),
        days[position % 2 === 0 ? 0 : 1],
      );
      break;
    }
    case LoanFrequency.Monthly:
      date = dayOfMonth(year, month + index, day);
      break;
  }
  // An invalid date has a NaN year.
  return date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : null;
}

/** The two days of each month: the 15th and the last, or 15 days apart. */
function biweeklyDays(
  year: number,
  month: number,
  day: number,
): [number, number] {
  if (day === 15 || day === daysIn(year, month)) return [15, LAST_DAY];
  return day < 15 ? [day, day + 15] : [day - 15, day];
}

const daysIn = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A day of a month, or its last one if it has fewer. */
export const dayOfMonth = (year: number, month: number, day: number): Date =>
  new Date(Date.UTC(year, month - 1, Math.min(day, daysIn(year, month))));
