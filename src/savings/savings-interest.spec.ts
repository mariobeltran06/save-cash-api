import { InterestPeriod } from '../loans/loan-enums.js';
import { estimateMonthlyInterest } from './savings-interest.js';

it.each([
  ['3.00', InterestPeriod.Yearly, '603.50', '1.51'],
  ['3.00', InterestPeriod.Monthly, '603.50', '18.11'],
  ['0.25', InterestPeriod.Yearly, '20.00', '0.00'],
  ['3.00', InterestPeriod.Yearly, '0.00', '0.00'],
  [null, null, '603.50', null],
])(
  'estimates a month at %s %% %s on %s as %s',
  (interestRate, interestPeriod, balance, expected) => {
    expect(
      estimateMonthlyInterest({ interestRate, interestPeriod }, balance),
    ).toBe(expected);
  },
);
