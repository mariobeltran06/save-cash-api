import { Matches } from 'class-validator';

/** From 0 to 100, with up to 2 decimals. */
export const PERCENTAGE = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export const IsPercentage = (): PropertyDecorator =>
  Matches(PERCENTAGE, {
    message:
      '$property must be a string with a percentage from 0 to 100 with up to 2 decimals, such as "10.50"',
  });
