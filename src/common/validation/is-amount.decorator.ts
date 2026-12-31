import { Matches } from 'class-validator';

/** Up to 10 digits and 2 decimals, like `numeric(12,2)`, and more than zero. */
export const AMOUNT = /^(?=.*[1-9])\d{1,10}(\.\d{1,2})?$/;

/** Money as a string, to keep it exact. */
export const IsAmount = (): PropertyDecorator =>
  Matches(AMOUNT, {
    message:
      '$property must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"',
  });

export const AMOUNT_OR_ZERO = /^\d{1,10}(\.\d{1,2})?$/;

export const IsAmountOrZero = (): PropertyDecorator =>
  Matches(AMOUNT_OR_ZERO, {
    message:
      '$property must be a string with a number of up to 10 digits and 2 decimals, such as "25.50" or "0"',
  });
