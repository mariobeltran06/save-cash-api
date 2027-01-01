import { fromCents, toCents } from '../common/money.js';
import { InvestmentMovementType } from './investment-enums.js';
import type { InvestmentMovement } from './investment-movement.entity.js';

type LedgerMovement = Pick<
  InvestmentMovement,
  'id' | 'type' | 'amount' | 'totalValue' | 'date'
>;

/** How the investment was doing when the user took money out. */
export interface WithdrawalResult {
  totalValue: string;
  /** What was still in it, without gains, before this withdrawal. */
  invested: string;
  /** Of it all, and not only of what was taken out. Negative in a loss. */
  gain: string;
  /** Null if there was nothing invested to compare with. */
  gainPercentage: string | null;
  /** The two parts of what was taken out. */
  withdrawnPrincipal: string;
  withdrawnGain: string;
  remainingValue: string;
}

export interface LedgerStep {
  investedAfter: string;
  /** Null in a contribution. */
  result: WithdrawalResult | null;
}

export interface InvestmentTotals {
  contributed: string;
  withdrawn: string;
  /** What is still in it, without gains. */
  invested: string;
  /** Of what was already taken out. */
  realizedGain: string | null;
  realizedGainPercentage: string | null;
  /** The day on which everything was taken out. */
  closedOn: string | null;
}

/**
 * Goes through all the movements of an investment, by date and then id. Each
 * withdrawal takes a part of what was invested, as big as the part that it takes
 * of the total value. So what stays keeps its own part, and no gain counts twice.
 */
export function replay(movements: LedgerMovement[]): InvestmentTotals & {
  steps: Map<string, LedgerStep>;
  /** There is one after everything was taken out, which can't be. */
  continuesAfterClosing: boolean;
} {
  const steps = new Map<string, LedgerStep>();
  let contributed = 0n;
  let withdrawn = 0n;
  let invested = 0n;
  let principalOut = 0n;
  let closedOn: string | null = null;
  let continuesAfterClosing = false;

  for (const { id, type, amount, totalValue, date } of movements) {
    if (closedOn !== null) continuesAfterClosing = true;
    const moved = toCents(amount);
    if (type === InvestmentMovementType.Contribution || totalValue === null) {
      contributed += moved;
      invested += moved;
      steps.set(id, { investedAfter: fromCents(invested), result: null });
      continue;
    }
    const value = toCents(totalValue);
    const gain = value - invested;
    const principal =
      moved === value ? invested : divide(invested * moved, value);
    const result = {
      totalValue,
      invested: fromCents(invested),
      gain: signed(gain),
      gainPercentage: percentage(gain, invested),
      withdrawnPrincipal: fromCents(principal),
      withdrawnGain: signed(moved - principal),
      remainingValue: fromCents(value - moved),
    };
    withdrawn += moved;
    principalOut += principal;
    invested -= principal;
    if (moved === value) closedOn = date;
    steps.set(id, { investedAfter: fromCents(invested), result });
  }

  const hasResult = [...steps.values()].some(({ result }) => result !== null);
  const realized = withdrawn - principalOut;
  return {
    steps,
    continuesAfterClosing,
    contributed: fromCents(contributed),
    withdrawn: fromCents(withdrawn),
    invested: fromCents(invested),
    realizedGain: hasResult ? signed(realized) : null,
    realizedGainPercentage: hasResult
      ? percentage(realized, principalOut)
      : null,
    closedOn,
  };
}

const signed = (cents: bigint): string =>
  cents < 0n ? `-${fromCents(-cents)}` : fromCents(cents);

/** To the nearest one, and a half goes up. Only for positive numbers. */
const divide = (dividend: bigint, divisor: bigint): bigint =>
  (2n * dividend + divisor) / (2n * divisor);

/** "12.34" is 12.34 %. */
function percentage(gain: bigint, invested: bigint): string | null {
  if (invested === 0n) return null;
  const size = divide((gain < 0n ? -gain : gain) * 10_000n, invested);
  return signed(gain < 0n ? -size : size);
}
