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
import { Bank } from '../banks/bank.entity.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { User } from '../users/user.entity.js';
import {
  ExtraPaymentEffect,
  TAX_OVERDUE_DAYS,
  TermUnit,
} from './credit-enums.js';
import type { Prepayment, RateChange } from './credit-ledger.js';

export const CREDIT_BANK_KEY = 'FK_bank_credits_bank';
export const CREDIT_CARD_KEY = 'FK_bank_credits_credit_card';
export const CREDIT_PAYMENT_DATE_CHECK =
  'CHK_bank_credits_first_payment_after_date';
export const CREDIT_TERM_CHECK = 'CHK_bank_credits_term';
export const CREDIT_INSURANCE_CHECK = 'CHK_bank_credits_insurance';

/** What was owed after the last payment. */
export const CREDIT_BALANCE =
  '("remaining_principal" + "remaining_interest" + "remaining_late_interest")';

/**
 * What the user owes to an institution, paid every month: a bank credit or, if
 * it has a credit card, an extra financing ("extrafinanciamiento") of that card.
 * If it says whether there's a tax amnesty, it's a debt with the tax office
 * ("Hacienda"): nobody lent that money, so it never came in.
 */
@Entity('bank_credits')
@Index(['userId', 'date', 'id'])
@Index(['creditCardId'])
// The bank of an extra financing is the one of its card.
@Check(
  'CHK_bank_credits_one_lender',
  'num_nonnulls("bank_id", "credit_card_id", "has_tax_amnesty") = 1',
)
@Check(
  'CHK_bank_credits_tax_amnesty',
  '("has_tax_amnesty" IS FALSE) = ("overdue_interest_rate" IS NOT NULL) AND ("has_tax_amnesty" IS NOT TRUE OR "interest_rate" = 0)',
)
@Check('CHK_bank_credits_amount_positive', '"amount" > 0')
// 40 years.
@Check(
  CREDIT_TERM_CHECK,
  `"term" * CASE "term_unit" WHEN 'years' THEN 12 ELSE 1 END BETWEEN 1 AND 480`,
)
@Check(
  CREDIT_INSURANCE_CHECK,
  '"insurance_amount" >= 0 AND ("installment_amount" IS NULL OR "insurance_amount" < "installment_amount")',
)
@Check(
  'CHK_bank_credits_balance_not_negative',
  'LEAST("remaining_principal", "remaining_interest", "remaining_late_interest") >= 0',
)
@Check(CREDIT_PAYMENT_DATE_CHECK, '"first_payment_date" >= "date"')
export class BankCredit {
  /** UUID v7: it grows with time, so it orders the credits of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'bank_id', type: 'varchar', length: 50, nullable: true })
  bankId!: string | null;

  @ManyToOne(() => Bank)
  @JoinColumn({ name: 'bank_id', foreignKeyConstraintName: CREDIT_BANK_KEY })
  bank!: Bank | null;

  @Column({ name: 'credit_card_id', type: 'uuid', nullable: true })
  creditCardId!: string | null;

  /** With the owner too, so PostgreSQL rejects someone else's card. */
  @ManyToOne(() => CreditCard)
  @JoinColumn([
    {
      name: 'credit_card_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: CREDIT_CARD_KEY,
    },
    { name: 'user_id', referencedColumnName: 'userId' },
  ])
  creditCard!: CreditCard | null;

  /** Only in the tax debts, and always in them. With one there's no interest. */
  @Column({ name: 'has_tax_amnesty', type: 'boolean', nullable: true })
  hasTaxAmnesty!: boolean | null;

  /** How many days a tax debt has its first rate. The others don't use it. */
  @Column({
    name: 'overdue_after_days',
    type: 'smallint',
    default: TAX_OVERDUE_DAYS,
  })
  overdueAfterDays!: number;

  /** The yearly rate of a tax debt after those days. Null with an amnesty. */
  @Column({
    name: 'overdue_interest_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  overdueInterestRate!: string | null;

  /** The later rates of a tax debt, by date. The first ones are its columns. */
  @Column({ name: 'rate_changes', type: 'jsonb', default: [] })
  rateChanges!: RateChange[];

  /** What is owed at first, without interest. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** A yearly percentage of the principal. */
  @Column({ name: 'interest_rate', type: 'numeric', precision: 5, scale: 2 })
  interestRate!: string;

  /** The same, on the overdue principal. Zero if the user didn't give it. */
  @Column({
    name: 'late_interest_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: 0,
  })
  lateInterestRate!: string;

  @Column({ type: 'smallint' })
  term!: number;

  @Column({
    name: 'term_unit',
    type: 'enum',
    enum: TermUnit,
    enumName: 'credit_term_unit',
    default: TermUnit.Months,
  })
  termUnit!: TermUnit;

  /** With the insurance. Null if the user left it to `installmentOf()`. */
  @Column({
    name: 'installment_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  installmentAmount!: string | null;

  /** The part of each installment that doesn't pay the debt. */
  @Column({
    name: 'insurance_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  insuranceAmount!: string;

  /**
   * The sums until the last payment, which `credit-ledger.ts` works out again in
   * the same transaction as any change. Wider than `amount`, so that many
   * payments can't overflow them.
   */
  @Column({
    name: 'paid_amount',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  paidAmount!: string;

  /** The parts of the payments that went straight to the principal, by date. */
  @Column({ type: 'jsonb', default: [] })
  prepayments!: Prepayment[];

  @Column({
    name: 'insurance_paid',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  insurancePaid!: string;

  @Column({
    name: 'late_interest_paid',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  lateInterestPaid!: string;

  /** The interest charged until `settledOn`. The later one isn't stored. */
  @Column({
    name: 'interest_amount',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  interestAmount!: string;

  @Column({
    name: 'remaining_principal',
    type: 'numeric',
    precision: 20,
    scale: 2,
  })
  remainingPrincipal!: string;

  /** The part of `interestAmount` that isn't paid. */
  @Column({
    name: 'remaining_interest',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  remainingInterest!: string;

  @Column({
    name: 'remaining_late_interest',
    type: 'numeric',
    precision: 20,
    scale: 2,
    default: 0,
  })
  remainingLateInterest!: string;

  /** The day of the last payment, or of the credit if it has none. */
  @Column({ name: 'settled_on', type: 'date' })
  settledOn!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ name: 'first_payment_date', type: 'date' })
  firstPaymentDate!: string;

  /**
   * The days of the month when the bank takes money straight to the principal,
   * besides the day of the installment.
   */
  @Column({
    name: 'principal_payment_days',
    type: 'smallint',
    array: true,
    default: [],
  })
  principalPaymentDays!: number[];

  @Column({
    name: 'extra_payment_effect',
    type: 'enum',
    enum: ExtraPaymentEffect,
    enumName: 'extra_payment_effect',
    default: ExtraPaymentEffect.ShorterTerm,
  })
  extraPaymentEffect!: ExtraPaymentEffect;

  /** The user's choice. Even so, a credit paid in full never counts. */
  @Column({ name: 'affects_balance', type: 'boolean', default: true })
  affectsBalance!: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
