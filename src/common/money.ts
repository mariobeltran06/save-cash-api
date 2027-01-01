/** PostgreSQL always writes the 2 decimals of a `numeric(…,2)`. */
export const toCents = (amount: string): bigint =>
  BigInt(amount.replace('.', ''));

export const fromCents = (cents: bigint): string =>
  cents < 0n
    ? `-${fromCents(-cents)}`
    : cents
        .toString()
        .padStart(3, '0')
        .replace(/(\d{2})$/, '.$1');

/** An amount of the user, "5" or "5.1", with the 2 decimals: "5.00", "5.10". */
export function withCents(amount: string): string {
  const [units = '0', decimals = ''] = amount.split('.');
  return `${units}.${decimals.padEnd(2, '0')}`;
}
