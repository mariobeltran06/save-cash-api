export enum AccountType {
  /** Money that the user puts aside, out of the balance of the month. */
  Savings = 'savings',
  /** "Cuenta corriente". Its money is available, so it's in the balance. */
  Checking = 'checking',
  /** "Cuenta simplificada": opened with few documents. Available money too. */
  Simplified = 'simplified',
}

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

/** What a movement is for, when it isn't only money put in or taken out. */
export enum SavingsPaidFor {
  Expense = 'expense',
  /** The money that came in. Only in the accounts of `/bank-accounts`. */
  Income = 'income',
  Loan = 'loan',
  /** Or an extra financing, or a debt with the tax office. */
  BankCredit = 'bank_credit',
  CreditCard = 'credit_card',
  Pawn = 'pawn',
  /** The money went into one. */
  TermDeposit = 'term_deposit',
  /** The money went into one, or came out of it in a deposit. */
  Investment = 'investment',
}
