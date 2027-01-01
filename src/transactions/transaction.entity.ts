import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Attachment } from '../attachments/attachment.entity.js';
import { Category } from '../categories/category.entity.js';
import { Country } from '../countries/country.entity.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { Pawn } from '../pawns/pawn.entity.js';
import { RecurringTransaction } from '../recurring-transactions/recurring-transaction.entity.js';
import { User } from '../users/user.entity.js';
import { PaymentMethod } from './payment-method.js';
import { type Remittance, REMITTANCE_ONLY_IN_INCOME } from './remittance.js';
import { TransactionType } from './transaction-type.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';

export const TRANSACTION_CATEGORY_KEY = 'FK_transactions_category';
export const TRANSACTION_AMOUNT_CHECK = 'CHK_transactions_amount_of_money';
export const TRANSACTION_REMITTANCE_CHECK = 'CHK_transactions_remittance';
export const TRANSACTION_COUNTRY_KEY = 'FK_transactions_country';
export const TRANSACTION_CARD_KEY = 'FK_transactions_credit_card';

/** Money that a user spent or received. */
@Entity('transactions')
@Index(['userId', 'date', 'id'])
@Index(['userId', 'categoryId', 'date', 'id'])
@Index(['userId', 'creditCardId', 'date', 'id'])
@Index(['recurringTransactionId', 'date', 'id'])
@Check('CHK_transactions_amount_positive', '"amount" > 0')
@Check(
  TRANSACTION_AMOUNT_CHECK,
  `"amount" IS NOT NULL OR "payment_method" IN ('points', 'miles')`,
)
@Check(
  'CHK_transactions_points',
  `("points" IS NOT NULL) = ("payment_method" IN ('points', 'miles')) AND "points" > 0`,
)
// The other methods lose it only when the card is deleted.
@Check(
  'CHK_transactions_cash_without_card',
  `"payment_method" <> 'cash' OR "credit_card_id" IS NULL`,
)
@Check(TRANSACTION_REMITTANCE_CHECK, REMITTANCE_ONLY_IN_INCOME)
export class Transaction implements Remittance {
  /** UUID v7: it grows with time, so it orders the transactions of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({
    type: 'enum',
    enum: TransactionType,
    enumName: 'transaction_type',
  })
  type!: TransactionType;

  @Column({ name: 'category_id', type: 'uuid', nullable: true })
  categoryId!: string | null;

  /**
   * The key has the owner and the type too, so PostgreSQL rejects a category of
   * another user or type. The migration adds what TypeORM can't declare:
   * `ON DELETE SET NULL (category_id)`, to clear only that column.
   */
  @ManyToOne(() => Category, { onDelete: 'SET NULL' })
  @JoinColumn([
    {
      name: 'category_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: TRANSACTION_CATEGORY_KEY,
    },
    { name: 'user_id', referencedColumnName: 'userId' },
    { name: 'type', referencedColumnName: 'type' },
  ])
  category!: Category | null;

  @Column({
    name: 'payment_method',
    type: 'enum',
    enum: PaymentMethod,
    enumName: 'payment_method',
    default: PaymentMethod.Cash,
  })
  paymentMethod!: PaymentMethod;

  /** The credit card that it was paid with, or whose rewards they are. */
  @Column({ name: 'credit_card_id', type: 'uuid', nullable: true })
  creditCardId!: string | null;

  /** With the owner too, and `ON DELETE SET NULL (credit_card_id)`, as above. */
  @ManyToOne(() => CreditCard, { onDelete: 'SET NULL' })
  @JoinColumn([
    {
      name: 'credit_card_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: TRANSACTION_CARD_KEY,
    },
    { name: 'user_id', referencedColumnName: 'userId' },
  ])
  creditCard!: CreditCard | null;

  /**
   * The pawn whose item wasn't recovered, when this is the income of that. Only
   * the pawn changes its amount and date, or deletes it.
   */
  @Column({ name: 'pawn_id', type: 'uuid', nullable: true })
  pawnId!: string | null;

  @OneToOne(() => Pawn, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pawn_id' })
  pawn!: Pawn | null;

  /** The recurring one that recorded it. After that, each changes alone. */
  @Column({ name: 'recurring_transaction_id', type: 'uuid', nullable: true })
  recurringTransactionId!: string | null;

  @ManyToOne(() => RecurringTransaction, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'recurring_transaction_id' })
  recurringTransaction!: RecurringTransaction | null;

  /**
   * The error code of why a recurring one couldn't move the money of its
   * account. Null once the user says how it was paid.
   */
  @Column({
    name: 'account_issue',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  accountIssue!: string | null;

  /**
   * In dollars and always positive: `type` gives the sign. A string, to keep it
   * exact. Only what has `points` can do without it.
   */
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  amount!: string | null;

  /** How many points or miles, by `paymentMethod`. Null with the others. */
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  points!: string | null;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** What is known of a remittance. All null if it isn't one. */
  @Column({
    name: 'remittance_sender',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  remittanceSender!: string | null;

  @Column({
    name: 'remittance_country',
    type: 'varchar',
    length: 2,
    nullable: true,
  })
  remittanceCountry!: string | null;

  @ManyToOne(() => Country)
  @JoinColumn({
    name: 'remittance_country',
    foreignKeyConstraintName: TRANSACTION_COUNTRY_KEY,
  })
  country!: Country | null;

  @Column({
    name: 'remittance_channel',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  remittanceChannel!: string | null;

  /** The receipt. `Relation`, because the two entities import each other. */
  @OneToOne(() => Attachment, (attachment) => attachment.transaction)
  attachment!: Relation<Attachment> | null;

  /** The withdrawal that paid it, if it was from a savings account. */
  @OneToOne(() => SavingsMovement, (movement) => movement.transaction)
  savingsMovement?: Relation<SavingsMovement> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
