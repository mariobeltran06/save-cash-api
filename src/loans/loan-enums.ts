export enum LoanDirection {
  /** The user received the money and owes it. */
  Borrowed = 'borrowed',
  /** The user gave the money and is owed it. */
  Lent = 'lent',
}

export enum LoanFrequency {
  Daily = 'daily',
  Weekly = 'weekly',
  /** Twice a month, such as the 15th and the last day. */
  Biweekly = 'biweekly',
  Monthly = 'monthly',
}

/** What the interest rate refers to. It's always charged every month. */
export enum InterestPeriod {
  Monthly = 'monthly',
  Yearly = 'yearly',
}

/** Not stored: it comes from the amounts. */
export enum LoanStatus {
  Pending = 'pending',
  Paid = 'paid',
}

export enum LoanMovementType {
  /** More money lent: the debt grows. */
  Addition = 'addition',
  /** Money given back: the debt shrinks. */
  Payment = 'payment',
}
