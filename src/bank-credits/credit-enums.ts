/** Who is owed, which never changes. Not stored: it comes from the columns. */
export enum CreditKind {
  Bank = 'bank',
  ExtraFinancing = 'extra_financing',
  TaxDebt = 'tax_debt',
}

export enum TermUnit {
  Months = 'months',
  Years = 'years',
}

/** What the bank does after a payment straight to the principal. */
export enum ExtraPaymentEffect {
  /** The same installment, so the debt ends sooner. */
  ShorterTerm = 'shorter_term',
  /** The same last day, so each installment is less. */
  LowerInstallment = 'lower_installment',
}
