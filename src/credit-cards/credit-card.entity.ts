import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Bank } from '../banks/bank.entity.js';
import { User } from '../users/user.entity.js';
import { CardStatus, InsuranceFrequency } from './card-enums.js';

export const CARD_BANK_KEY = 'FK_credit_cards_bank';
export const CARD_INSURANCE_CHECK = 'CHK_credit_cards_insurance';
export const CARD_OVERDRAFT_CHECK = 'CHK_credit_cards_overdraft';

/**
 * A credit card of the user. What is bought with it are `transactions` with its
 * id, and what is owed is always summed from them and the payments. Never keep
 * the full number, the expiry date or the CVV here.
 */
@Entity('credit_cards')
@Index(['userId', 'date', 'id'])
// For the foreign key of `transactions`, which has the owner too.
@Unique('UQ_credit_cards_id_user', ['id', 'userId'])
@Check('CHK_credit_cards_limit_positive', '"credit_limit" > 0')
@Check('CHK_credit_cards_initial_balance', '"initial_balance" >= 0')
@Check(
  'CHK_credit_cards_days',
  '"closing_day" BETWEEN 1 AND 31 AND "payment_day" BETWEEN 1 AND 31',
)
@Check(
  CARD_INSURANCE_CHECK,
  `("insurance_frequency" = 'none') = ("insurance_amount" IS NULL)`,
)
@Check(
  CARD_OVERDRAFT_CHECK,
  'num_nonnulls("overdraft_rate", "overdraft_amount") <= 1',
)
export class CreditCard {
  /** UUID v7: it grows with time, so it orders the cards of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'bank_id', type: 'varchar', length: 50 })
  bankId!: string;

  @ManyToOne(() => Bank)
  @JoinColumn({ name: 'bank_id', foreignKeyConstraintName: CARD_BANK_KEY })
  bank!: Bank;

  @Column({ type: 'varchar', length: 50 })
  name!: string;

  @Column({
    name: 'last_four_digits',
    type: 'varchar',
    length: 4,
    nullable: true,
  })
  lastFourDigits!: string | null;

  @Column({ name: 'credit_limit', type: 'numeric', precision: 12, scale: 2 })
  creditLimit!: string;

  /** A yearly percentage. Like the next ones, only for `estimateCharges()`. */
  @Column({ name: 'interest_rate', type: 'numeric', precision: 5, scale: 2 })
  interestRate!: string;

  /** A yearly percentage of what wasn't paid on time. */
  @Column({
    name: 'late_interest_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  lateInterestRate!: string | null;

  /** What the bank charges for going over the limit: a percentage of that... */
  @Column({
    name: 'overdraft_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  overdraftRate!: string | null;

  /** ...or a fixed amount, but not both. */
  @Column({
    name: 'overdraft_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  overdraftAmount!: string | null;

  @Column({
    name: 'insurance_frequency',
    type: 'enum',
    enum: InsuranceFrequency,
    enumName: 'card_insurance_frequency',
    default: InsuranceFrequency.None,
  })
  insuranceFrequency!: InsuranceFrequency;

  /** Null only if there's no insurance. */
  @Column({
    name: 'insurance_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  insuranceAmount!: string | null;

  /** A percentage of what the statement says. */
  @Column({
    name: 'minimum_payment_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  minimumPaymentRate!: string | null;

  /** The last day of each statement. A month without it uses its last one. */
  @Column({ name: 'closing_day', type: 'smallint' })
  closingDay!: number;

  @Column({ name: 'payment_day', type: 'smallint' })
  paymentDay!: number;

  /** What was owed on `date`. The purchases behind it aren't recorded. */
  @Column({
    name: 'initial_balance',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  initialBalance!: string;

  /** The user's calendar day (`YYYY-MM-DD`) since the card is tracked. */
  @Column({ type: 'date' })
  date!: string;

  @Column({
    type: 'enum',
    enum: CardStatus,
    enumName: 'credit_card_status',
    default: CardStatus.Active,
  })
  status!: CardStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
