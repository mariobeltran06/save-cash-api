import {
  DepositTermUnit,
  InterestPayment,
  TermDepositStatus,
} from './deposit-enums.js';
import {
  dueDateOf,
  estimateInterest,
  maturityAmount,
  statusOn,
} from './deposit-terms.js';

const { Days, Months, Years } = DepositTermUnit;
const DEPOSIT = {
  amount: '1000.00',
  interestRate: '5.00',
  date: '2026-01-10',
  dueDate: '2026-07-09',
};

it.each([
  ['2026-01-10', 180, Days, '2026-07-09'],
  ['2026-01-31', 1, Months, '2026-02-28'],
  ['2026-08-31', 6, Months, '2027-02-28'],
  ['2028-02-29', 1, Years, '2029-02-28'],
  ['2026-01-10', 10, Years, '2036-01-10'],
  ['2026-01-10', 11, Years, null],
  ['2026-01-10', 121, Months, null],
  ['9999-12-31', 1, Days, null],
])('%s plus %i %s is %s', (date, term, termUnit, dueDate) => {
  expect(dueDateOf({ date, term, termUnit })).toBe(dueDate);
});

it.each([
  [{}, '24.66'],
  [{ dueDate: '2027-01-10' }, '50.00'],
  [{ interestRate: '0.00' }, '0.00'],
  [{ amount: '0.01' }, '0.00'],
  [{ amount: '9999999999.99', dueDate: '2027-01-10' }, '500000000.00'],
])('with %o it earns %s', (change, interest) => {
  expect(estimateInterest({ ...DEPOSIT, ...change })).toBe(interest);
});

it('gives back the interest at the end, unless it was paid every month', () => {
  const { AtMaturity, Monthly } = InterestPayment;
  expect(maturityAmount({ ...DEPOSIT, interestPayment: AtMaturity })).toBe(
    '1024.66',
  );
  expect(maturityAmount({ ...DEPOSIT, interestPayment: Monthly })).toBe(
    '1000.00',
  );
});

it.each([
  [null, '2026-07-08', TermDepositStatus.Active],
  [null, '2026-07-09', TermDepositStatus.Matured],
  ['2026-03-01', '2026-03-02', TermDepositStatus.Withdrawn],
])('withdrawn on %s, on %s it is %s', (withdrawnOn, day, status) => {
  expect(statusOn({ ...DEPOSIT, withdrawnOn }, day)).toBe(status);
});
