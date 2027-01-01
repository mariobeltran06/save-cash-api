export enum DepositTermUnit {
  Days = 'days',
  Months = 'months',
  Years = 'years',
}

/** When the bank hands over the interest. */
export enum InterestPayment {
  /** All of it on the due date, with the money. */
  AtMaturity = 'at_maturity',
  /** Every month, so on the due date only the money is left. */
  Monthly = 'monthly',
}

/** Not stored: it comes from the dates. */
export enum TermDepositStatus {
  Active = 'active',
  /** The term is over, but the money is still in the bank. */
  Matured = 'matured',
  Withdrawn = 'withdrawn',
}
