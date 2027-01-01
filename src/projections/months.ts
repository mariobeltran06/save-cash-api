import { dayOfMonth } from '../loans/loan-schedule.js';

/** The month (`YYYY-MM`) of a day. */
export const monthOf = (day: string): string => day.slice(0, 7);

/** The month that comes `count` months after another one, or before it. */
export function addMonths(month: string, count: number): string {
  const [year = 0, number = 0] = month.split('-').map(Number);
  return monthOf(dayOfMonth(year, number + count, 1).toISOString());
}

export const firstDayOf = (month: string): string => `${month}-01`;

export function lastDayOf(month: string): string {
  const [year = 0, number = 0] = month.split('-').map(Number);
  return dayOfMonth(year, number, 31).toISOString().slice(0, 10);
}
