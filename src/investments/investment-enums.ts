export enum InvestmentMovementType {
  /** Money that the user puts in. */
  Contribution = 'contribution',
  /** Money that the user takes out, with its part of the gain or the loss. */
  Withdrawal = 'withdrawal',
}

export enum InvestmentStatus {
  Active = 'active',
  /** Everything was withdrawn, or lost. */
  Closed = 'closed',
}
