import { dayOfMonth } from '../loans/loan-schedule.js';
import type { CreditCard } from './credit-card.entity.js';

export interface CardCycle {
  /** The last day of the last statement. It's over, so it's before today. */
  lastClosingDate: string;
  /** When that statement has to be paid. */
  dueDate: string;
  /** The last day of the statement that is open now. */
  nextClosingDate: string;
}

/** The statements of a card around a day (`YYYY-MM-DD`). */
export function cycleOn(
  { closingDay, paymentDay }: Pick<CreditCard, 'closingDay' | 'paymentDay'>,
  day: string,
): CardCycle {
  const [year = 0, month = 0] = day.split('-').map(Number);
  const dateOf = (offset: number, dayNumber: number): string =>
    dayOfMonth(year, month + offset, dayNumber)
      .toISOString()
      .slice(0, 10);

  const last = dateOf(0, closingDay) < day ? 0 : -1;
  const lastClosingDate = dateOf(last, closingDay);
  const sameMonth = dateOf(last, paymentDay);
  return {
    lastClosingDate,
    dueDate:
      sameMonth > lastClosingDate ? sameMonth : dateOf(last + 1, paymentDay),
    nextClosingDate: dateOf(last + 1, closingDay),
  };
}
