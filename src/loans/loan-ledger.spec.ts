import { fromCents } from '../common/money.js';
import { InterestPeriod, LoanMovementType } from './loan-enums.js';
import { balanceOn, settle } from './loan-ledger.js';

const { Addition, Payment } = LoanMovementType;
const LOAN = {
  amount: '500.00',
  interestRate: '10.00',
  interestPeriod: InterestPeriod.Monthly,
  date: '2026-01-31',
};
const move = (
  type: LoanMovementType,
  amount: string,
  date: string,
  principalAmount = '0.00',
) => ({ type, amount, date, principalAmount });

const interestOn = (day: string, change = {}) => {
  const loan = { ...LOAN, ...change };
  const sums = settle(loan, []);
  if (!sums) throw new Error('Paid too much');
  return fromCents(balanceOn({ ...loan, ...sums }, day).interest);
};

describe('interest', () => {
  it.each([
    ['2026-01-31', '0.00'],
    ['2026-02-27', '0.00'],
    ['2026-02-28', '50.00'],
    // On the 550 that are owed by then.
    ['2026-03-31', '105.00'],
  ])('monthly, on %s', (day, interest) => {
    expect(interestOn(day)).toBe(interest);
  });

  it.each([
    ['2026-02-28', '5.00'],
    ['2026-03-31', '10.05'],
    ['2027-01-31', '63.41'],
  ])('yearly, in twelfths, on %s', (day, interest) => {
    const yearly = {
      interestRate: '12.00',
      interestPeriod: InterestPeriod.Yearly,
    };
    expect(interestOn(day, yearly)).toBe(interest);
  });

  it('is nothing without a rate', () => {
    const none = { interestRate: '0.00', interestPeriod: null };
    expect(interestOn('2036-01-31', none)).toBe('0.00');
  });

  it('stops growing before it overflows the column', () => {
    const interest = interestOn('2999-01-31', { interestRate: '100.00' });
    expect(Number(interest)).toBeLessThan(1e11);
  });
});

describe('settle', () => {
  it('charges only what is owed on each day', () => {
    const sums = settle(LOAN, [
      move(Payment, '200.00', '2026-02-10'),
      // The day of the charge: 30 on 300, before the payment.
      move(Payment, '130.00', '2026-02-28'),
      move(Addition, '100.00', '2026-03-01'),
    ]);
    expect(sums).toEqual({
      addedAmount: '100.00',
      paidAmount: '330.00',
      prepaidPrincipal: '0.00',
      // 500 - 200 - (130 - 30 of interest) + 100.
      remainingPrincipal: '300.00',
      interestAmount: '30.00',
      settledOn: '2026-03-01',
    });
    if (!sums) return;
    // 30 more on 300: what was charged isn't charged again.
    expect(balanceOn({ ...LOAN, ...sums }, '2026-03-31')).toEqual({
      interest: 6000n,
      total: 66000n,
      remaining: 33000n,
    });
  });

  it('rejects paying more than what is owed that day', () => {
    expect(
      settle(LOAN, [move(Payment, '500.00', '2026-02-27')]),
    ).not.toBeNull();
    expect(settle(LOAN, [move(Payment, '500.01', '2026-02-27')])).toBeNull();
    expect(
      settle(LOAN, [move(Payment, '550.00', '2026-02-28')]),
    ).not.toBeNull();
  });

  it('charges nothing more once it is paid', () => {
    const sums = settle(LOAN, [move(Payment, '500.00', '2026-02-01')]);
    expect(sums && balanceOn({ ...LOAN, ...sums }, '2030-01-01')).toMatchObject(
      {
        remaining: 0n,
      },
    );
  });

  it('covers the interest before the principal, unless told otherwise', () => {
    // 50 of interest are owed that day.
    const pay = (amount: string, principal?: string) =>
      settle(LOAN, [move(Payment, amount, '2026-02-28', principal)]);
    expect(pay('30.00')).toMatchObject({ remainingPrincipal: '500.00' });
    expect(pay('70.00')).toMatchObject({ remainingPrincipal: '480.00' });
    expect(pay('70.00', '70.00')).toMatchObject({
      prepaidPrincipal: '70.00',
      remainingPrincipal: '430.00',
    });
    expect(pay('550.00', '500.00')).toMatchObject({
      remainingPrincipal: '0.00',
    });
    // It fits in the debt, but not in the principal.
    expect(pay('500.01', '500.01')).toBeNull();
  });
});
