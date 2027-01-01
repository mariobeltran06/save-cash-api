export enum SavingsAccountStatus {
  Active = 'active',
  /** The user doesn't use it any more, so it has no money. */
  Closed = 'closed',
}

export enum SavingsGoalStatus {
  /** The user still saves for it. */
  Active = 'active',
  /** The user did it, and may have spent the money. */
  Completed = 'completed',
}

export enum SavingsMovementType {
  /** Money that the user puts aside. */
  Deposit = 'deposit',
  /** Money that goes back to the user, to spend it or to another account. */
  Withdrawal = 'withdrawal',
  /** What the bank pays. It stays in the account. */
  Interest = 'interest',
}

/** What a withdrawal paid, when it isn't only money that the user took out. */
export enum SavingsPaidFor {
  Expense = 'expense',
  Loan = 'loan',
  /** Or an extra financing. */
  BankCredit = 'bank_credit',
  CreditCard = 'credit_card',
  Pawn = 'pawn',
  /** The money went into one. */
  TermDeposit = 'term_deposit',
}
