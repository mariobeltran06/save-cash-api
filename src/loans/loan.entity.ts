import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';
import { InterestPeriod, LoanDirection, LoanFrequency } from './loan-enums.js';

export const LOAN_PAYMENT_DATE_CHECK = 'CHK_loans_first_payment_after_date';
export const LOAN_INTEREST_PERIOD_CHECK = 'CHK_loans_interest_period';

/** What was owed after the last movement. */
export const LOAN_BALANCE =
  '("amount" + "added_amount" + "interest_amount" - "paid_amount")';

/** Money lent between the user and someone else. Only the user sees it. */
@Entity('loans')
@Index(['userId', 'date', 'id'])
@Check('CHK_loans_amount_positive', '"amount" > 0')
@Check(
  LOAN_INTEREST_PERIOD_CHECK,
  '"interest_rate" = 0 OR "interest_period" IS NOT NULL',
)
@Check('CHK_loans_installment_positive', '"installment_amount" > 0')
@Check('CHK_loans_balance_not_negative', `${LOAN_BALANCE} >= 0`)
@Check(
  'CHK_loans_counterparty',
  'num_nonnulls("email", "first_name") = 1 AND num_nonnulls("first_name", "last_name") <> 1',
)
@Check(LOAN_PAYMENT_DATE_CHECK, '"first_payment_date" >= "date"')
export class Loan {
  /** UUID v7: it grows with time, so it orders the loans of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'enum', enum: LoanDirection, enumName: 'loan_direction' })
  direction!: LoanDirection;

  /** The other side, when it had an account at the time. Else, its name. */
  @Column({ type: 'varchar', length: 254, nullable: true })
  email!: string | null;

  @Column({ name: 'first_name', type: 'varchar', length: 100, nullable: true })
  firstName!: string | null;

  @Column({ name: 'last_name', type: 'varchar', length: 100, nullable: true })
  lastName!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  relationship!: string | null;

  /** What was lent at first. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /**
   * The sums until its last movement, which `loan-ledger.ts` works out again in
   * the same transaction as any change. Wider than `amount`, so that many
   * movements can't overflow them.
   */
  @Column({
    name: 'added_amount',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  addedAmount!: string;

  @Column({
    name: 'paid_amount',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  paidAmount!: string;

  /** The part of `paidAmount` that didn't count as installments. */
  @Column({
    name: 'prepaid_principal',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  prepaidPrincipal!: string;

  /** What is owed without interest. */
  @Column({
    name: 'remaining_principal',
    type: 'numeric',
    precision: 20,
    scale: 2,
  })
  remainingPrincipal!: string;

  /** The interest charged until `settledOn`. The later one isn't stored. */
  @Column({
    name: 'interest_amount',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  interestAmount!: string;

  /** The day of the last movement, or of the loan if it has none. */
  @Column({ name: 'settled_on', type: 'date' })
  settledOn!: string;

  /** A percentage of what is owed, for each `interestPeriod`. */
  @Column({
    name: 'interest_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: 0,
  })
  interestRate!: string;

  @Column({
    name: 'interest_period',
    type: 'enum',
    enum: InterestPeriod,
    enumName: 'interest_period',
    nullable: true,
  })
  interestPeriod!: InterestPeriod | null;

  @Column({
    name: 'installment_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  installmentAmount!: string;

  @Column({ type: 'enum', enum: LoanFrequency, enumName: 'loan_frequency' })
  frequency!: LoanFrequency;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ name: 'first_payment_date', type: 'date' })
  firstPaymentDate!: string;

  /** The user's choice. Even so, a loan paid in full never counts. */
  @Column({ name: 'affects_balance', type: 'boolean', default: true })
  affectsBalance!: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
