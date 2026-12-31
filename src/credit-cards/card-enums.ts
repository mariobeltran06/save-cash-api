export enum CardStatus {
  Active = 'active',
  /** The user doesn't use it any more, but it can still be paid. */
  Closed = 'closed',
}

/** How often the bank charges the insurance of the card. */
export enum InsuranceFrequency {
  None = 'none',
  Monthly = 'monthly',
  Yearly = 'yearly',
}

/** What the user chose to pay. */
export enum CardPaymentType {
  /** The minimum of the last statement. */
  Minimum = 'minimum',
  /** "De contado": all of the last statement, so there's no interest. */
  Statement = 'statement',
  /** All that is owed, with what was bought after the statement. */
  Total = 'total',
  Other = 'other',
}

/** Where the money of a payment to the card came from. */
export enum CardPaymentMethod {
  Cash = 'cash',
  /** The one that the same card gave. */
  Cashback = 'cashback',
}
