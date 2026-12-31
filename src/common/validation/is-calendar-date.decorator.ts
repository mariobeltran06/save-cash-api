import { isISO8601, ValidateBy } from 'class-validator';

/** A real day written as `YYYY-MM-DD`, with no time or zone, from year 1000 on. */
export const isCalendarDate = (value: unknown): boolean =>
  typeof value === 'string' &&
  /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
  isISO8601(value, { strict: true });

export const IsCalendarDate = (): PropertyDecorator =>
  ValidateBy({
    name: 'isCalendarDate',
    validator: {
      validate: isCalendarDate,
      defaultMessage: () => '$property must be a valid date (YYYY-MM-DD)',
    },
  });
