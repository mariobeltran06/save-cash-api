import { InvestmentMovementType } from './investment-enums.js';
import { replay } from './investment-ledger.js';

let id = 0;
const put = (amount: string) => ({
  id: String(++id),
  type: InvestmentMovementType.Contribution,
  amount,
  totalValue: null,
  date: '2026-01-10',
});
const take = (amount: string, totalValue: string) => ({
  id: String(++id),
  type: InvestmentMovementType.Withdrawal,
  amount,
  totalValue,
  date: '2026-06-10',
});
const resultsOf = (movements: Parameters<typeof replay>[0]) =>
  [...replay(movements).steps.values()].flatMap(({ result }) => result ?? []);

it('has no gain until something is taken out', () => {
  expect(replay([put('1000.00'), put('500.00')])).toMatchObject({
    contributed: '1500.00',
    invested: '1500.00',
    withdrawn: '0.00',
    realizedGain: null,
    realizedGainPercentage: null,
    closedOn: null,
  });
});

it('works out the gain when everything is taken out', () => {
  const movements = [put('1000.00'), put('500.00'), take('1800.00', '1800.00')];
  expect(replay(movements)).toMatchObject({
    invested: '0.00',
    withdrawn: '1800.00',
    realizedGain: '300.00',
    realizedGainPercentage: '20.00',
    closedOn: '2026-06-10',
    continuesAfterClosing: false,
  });
});

it('splits a part, so that no gain counts twice', () => {
  const movements = [
    put('1000.00'),
    take('300.00', '1200.00'),
    take('900.00', '900.00'),
  ];
  expect(resultsOf(movements)).toEqual([
    {
      totalValue: '1200.00',
      invested: '1000.00',
      gain: '200.00',
      gainPercentage: '20.00',
      withdrawnPrincipal: '250.00',
      withdrawnGain: '50.00',
      remainingValue: '900.00',
    },
    {
      totalValue: '900.00',
      invested: '750.00',
      gain: '150.00',
      gainPercentage: '20.00',
      withdrawnPrincipal: '750.00',
      withdrawnGain: '150.00',
      remainingValue: '0.00',
    },
  ]);
  expect(replay(movements).realizedGain).toBe('200.00');
});

it('works out a loss, even of everything', () => {
  expect(resultsOf([put('300.00'), take('100.00', '200.00')])).toMatchObject([
    {
      gain: '-100.00',
      gainPercentage: '-33.33',
      withdrawnPrincipal: '150.00',
      withdrawnGain: '-50.00',
    },
  ]);
  expect(replay([put('300.00'), take('0.00', '0.00')])).toMatchObject({
    invested: '0.00',
    realizedGain: '-300.00',
    realizedGainPercentage: '-100.00',
    closedOn: '2026-06-10',
  });
});

it('has no percentage when rounding left nothing invested', () => {
  const movements = [
    put('0.01'),
    take('99.99', '100.00'),
    take('0.01', '0.01'),
  ];
  expect(resultsOf(movements)[1]).toMatchObject({
    invested: '0.00',
    gain: '0.01',
    gainPercentage: null,
  });
});

it('sees a movement after everything was taken out', () => {
  expect(
    replay([put('10.00'), take('10.00', '10.00'), put('5.00')])
      .continuesAfterClosing,
  ).toBe(true);
});
