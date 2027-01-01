export enum RecurringFrequency {
  Daily = 'daily',
  Weekly = 'weekly',
  /** Twice a month, such as the 15th and the last day. */
  Biweekly = 'biweekly',
  Monthly = 'monthly',
  Yearly = 'yearly',
}

/** Not stored: it comes from the pause and the next date. */
export enum RecurringStatus {
  /** It has a next date. */
  Active = 'active',
  Paused = 'paused',
  /** No date is left before its end. */
  Finished = 'finished',
}
