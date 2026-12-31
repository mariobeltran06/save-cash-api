/** Not a column: it says whether a transaction has a credit card. */
export enum PaymentMethod {
  /** Any money that the user already had: also a debit card or a transfer. */
  Cash = 'cash',
  CreditCard = 'credit_card',
}
