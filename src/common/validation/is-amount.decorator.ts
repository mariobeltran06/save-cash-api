import { Matches } from 'class-validator';

/** Up to 10 digits and 2 decimals, like `numeric(12,2)`, and more than zero. */
export const AMOUNT = /^(?=.*[1-9])\d{1,10}(\.\d{1,2})?$/;

/** Money as a string, to keep it exact. */
export const IsAmount = (): PropertyDecorator =>
  Matches(AMOUNT, {
    message:
      '$property must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"',
  });
