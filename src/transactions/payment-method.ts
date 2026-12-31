/** How an expense was paid, or what an income was received as. */
export enum PaymentMethod {
  /** Any money that the user already had: also a debit card or a transfer. */
  Cash = 'cash',
  /** An expense raises what is owed on the card; an income is a refund. */
  CreditCard = 'credit_card',
  /** What a card gives. This one is in dollars, so it's part of the balance. */
  Cashback = 'cashback',
  /** Not money: they're counted in `points`, and never in the balance. */
  Points = 'points',
  Miles = 'miles',
}

export const isReward = (method: PaymentMethod): boolean =>
  method !== PaymentMethod.Cash && method !== PaymentMethod.CreditCard;

export const isPoints = (method?: PaymentMethod): boolean =>
  method === PaymentMethod.Points || method === PaymentMethod.Miles;

/** For SQL: leaves out what was received or paid without money. */
export const IS_MONEY = `"payment_method" NOT IN ('points', 'miles')`;
