import { fromCents, toCents } from './money.js';

describe('fromCents', () => {
  it.each(['0.00', '0.05', '12.30', '-0.05', '-12.30'])(
    'writes %s back',
    (amount) => {
      expect(fromCents(toCents(amount))).toBe(amount);
    },
  );
});
