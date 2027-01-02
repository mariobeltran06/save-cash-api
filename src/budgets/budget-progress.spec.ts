import { BudgetStatus, progressOf } from './budget-progress.js';

describe('progressOf', () => {
  it.each([
    ['0', '200.00', 0, BudgetStatus.OnTrack],
    ['159.99', '40.01', 79, BudgetStatus.OnTrack],
    ['160.00', '40.00', 80, BudgetStatus.NearLimit],
    ['199.99', '0.01', 99, BudgetStatus.NearLimit],
    ['200.00', '0.00', 100, BudgetStatus.NearLimit],
    ['200.01', '-0.01', 100, BudgetStatus.Exceeded],
    ['500.00', '-300.00', 250, BudgetStatus.Exceeded],
  ])(
    'says what is left of 200.00 after spending %s',
    (spent, remaining, usedPercentage, status) => {
      expect(progressOf('200.00', spent)).toMatchObject({
        remaining,
        usedPercentage,
        status,
      });
    },
  );

  it('always writes the 2 decimals', () => {
    expect(progressOf('200.00', '0').spent).toBe('0.00');
  });
});
