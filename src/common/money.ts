/** PostgreSQL always writes the 2 decimals of a `numeric(…,2)`. */
export const toCents = (amount: string): bigint =>
  BigInt(amount.replace('.', ''));

/** Only for amounts that can't be negative. */
export const fromCents = (cents: bigint): string =>
  cents
    .toString()
    .padStart(3, '0')
    .replace(/(\d{2})$/, '.$1');
