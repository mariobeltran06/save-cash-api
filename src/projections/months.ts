import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { PageMeta } from '../common/pagination/page.js';
import { paginateList } from '../common/pagination/paginate-list.js';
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

/** A month and the `count` that come after it. */
export const monthsFrom = (month: string, count: number): string[] =>
  Array.from({ length: count + 1 }, (_, index) => addMonths(month, index));

/** One page of a projection, whose rows are always from the current month. */
export const pageOfMonths = <T extends { month: string }>(
  rows: T[],
  page: PageQueryDto,
  name: string,
): { items: T[]; meta: PageMeta } =>
  paginateList(
    rows,
    page,
    `${name} ${rows[0]?.month ?? ''} ${String(rows.length - 1)}`,
    ({ month }) => ({ value: month.replace('-', ''), id: '' }),
    'ASC',
  );
