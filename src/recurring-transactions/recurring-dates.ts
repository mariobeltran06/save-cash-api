import { LoanFrequency } from '../loans/loan-enums.js';
import { installmentDate } from '../loans/loan-schedule.js';
import { RecurringFrequency } from './recurring-enums.js';

/** When it happens. `endDate` is included. */
export interface RecurringDates {
  startDate: string;
  endDate: string | null;
  frequency: RecurringFrequency;
}

/** The same dates as the installments of a loan, and how many make one step. */
const STEPS: Record<RecurringFrequency, [LoanFrequency, number]> = {
  [RecurringFrequency.Daily]: [LoanFrequency.Daily, 1],
  [RecurringFrequency.Weekly]: [LoanFrequency.Weekly, 1],
  [RecurringFrequency.Biweekly]: [LoanFrequency.Biweekly, 1],
  [RecurringFrequency.Monthly]: [LoanFrequency.Monthly, 1],
  [RecurringFrequency.Yearly]: [LoanFrequency.Monthly, 12],
};

/** The first date on `day` or after it. Null if it ends before. */
export function firstDateFrom(
  { startDate, endDate, frequency }: RecurringDates,
  day: string,
): string | null {
  const [unit, step] = STEPS[frequency];
  const dateOf = (index: number) =>
    installmentDate(startDate, unit, index * step);
  const isBefore = (index: number) => (dateOf(index) ?? '9999-12-31') < day;

  // A binary search, because the start can be many years ago.
  let high = 1;
  while (isBefore(high)) high *= 2;
  let low = 0;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (isBefore(middle)) low = middle + 1;
    else high = middle;
  }
  const date = dateOf(low);
  return date !== null && (endDate === null || date <= endDate) ? date : null;
}

export function dayAfter(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** From `first`, which is one of its dates if it has any, to `last`, included. */
export function datesBetween(
  dates: RecurringDates,
  first: string | null,
  last: string,
): string[] {
  const found: string[] = [];
  let date = first;
  while (date !== null && date <= last) {
    found.push(date);
    date = firstDateFrom(dates, dayAfter(date));
  }
  return found;
}
