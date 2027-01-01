import { debtOn } from './pawn-ledger.js';

const PAWN = { amount: '200.00', interestRate: '10.00', date: '2026-01-31' };

describe('debtOn', () => {
  it.each([
    // Before the pawn.
    ['2026-01-30', 0n],
    ['2026-01-31', 2_000n],
    // A short month ends on its last day.
    ['2026-02-28', 2_000n],
    ['2026-03-01', 4_000n],
    ['2026-03-31', 4_000n],
    ['2026-04-01', 6_000n],
  ])('charges every month that starts: %s', (day, interest) => {
    expect(debtOn(PAWN, [], day)).toEqual({
      interest,
      principal: 20_000n,
      remaining: 20_000n + interest,
    });
  });

  it('covers the interest first, and then lowers the next one', () => {
    const payments = [
      { amount: '15.00', date: '2026-02-10' },
      { amount: '55.00', date: '2026-02-20' },
    ];
    expect(debtOn(PAWN, payments, '2026-02-28')).toEqual({
      interest: 2_000n,
      principal: 15_000n,
      remaining: 15_000n,
    });
    expect(debtOn(PAWN, payments, '2026-03-01')).toEqual({
      interest: 3_500n,
      principal: 15_000n,
      remaining: 16_500n,
    });
  });

  it('does not charge interest on unpaid interest', () => {
    const payments = [{ amount: '5.00', date: '2026-02-10' }];
    expect(debtOn(PAWN, payments, '2026-03-01')?.remaining).toBe(23_500n);
  });

  it('rejects a payment of all that was owed', () => {
    const pay = (amount: string) =>
      debtOn(PAWN, [{ amount, date: '2026-02-10' }], '2026-02-10');
    expect(pay('219.99')?.remaining).toBe(1n);
    expect(pay('220.00')).toBeNull();
  });

  it('can have no interest, and rounds half a cent up', () => {
    const free = { ...PAWN, interestRate: '0.00' };
    expect(debtOn(free, [], '2030-01-01')?.remaining).toBe(20_000n);
    const small = { ...PAWN, amount: '0.05' };
    expect(debtOn(small, [], '2026-02-01')?.interest).toBe(1n);
  });
});
