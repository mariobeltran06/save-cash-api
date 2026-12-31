import { type CardEvent, cardTotals } from './card-balance.js';

type Event = [day: string, kind: CardEvent['kind'], amount: string];

/** The totals of February, in cents. */
const february = (initialBalance: string, ...events: Event[]) => {
  const { previous, ...month } = cardTotals(
    events.map(([day, kind, amount]) => ({
      cardId: 'visa',
      initialBalance,
      date: `2026-${day}`,
      kind,
      amount,
    })),
    '2026-02-01',
  );
  return [previous, month.in, month.out];
};

describe('cardTotals', () => {
  it('takes only what is not a recorded expense', () => {
    expect(
      february(
        '0.00',
        ['02-01', 'expense', '80.00'],
        ['02-02', 'payment', '100.00'],
      ),
    ).toEqual([0n, 0n, 2000n]);
  });

  it('gives back what was paid before buying', () => {
    expect(
      february(
        '0.00',
        ['01-10', 'payment', '100.00'],
        ['02-01', 'expense', '60.00'],
      ),
    ).toEqual([10000n, 6000n, 0n]);
    // In the same month nothing shows.
    expect(
      february(
        '0.00',
        ['02-01', 'payment', '100.00'],
        ['02-02', 'expense', '130.00'],
        ['02-03', 'payment', '30.00'],
      ),
    ).toEqual([0n, 0n, 0n]);
  });

  it('never gives back the debt that the card already had', () => {
    expect(
      february(
        '15.00',
        ['01-10', 'payment', '20.00'],
        ['02-01', 'expense', '50.00'],
        ['02-02', 'payment', '45.00'],
      ),
    ).toEqual([2000n, 500n, 0n]);
  });

  it('leaves the refunds to the incomes', () => {
    expect(
      february(
        '10.00',
        ['02-01', 'expense', '80.00'],
        ['02-02', 'payment', '80.00'],
        // 10 pay the old debt and 70 are in favour.
        ['02-03', 'refund', '80.00'],
        ['02-04', 'expense', '100.00'],
        ['02-05', 'payment', '31.00'],
      ),
    ).toEqual([0n, 0n, 100n]);
  });

  it('keeps the cards apart', () => {
    const event = { initialBalance: '0.00', date: '2026-02-01' };
    expect(
      cardTotals(
        [
          { ...event, cardId: 'visa', kind: 'expense', amount: '50.00' },
          { ...event, cardId: 'master', kind: 'payment', amount: '50.00' },
        ],
        '2026-02-01',
      ),
    ).toEqual({ previous: 0n, in: 0n, out: 5000n });
  });
});
