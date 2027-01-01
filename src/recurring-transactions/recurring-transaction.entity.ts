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
import { Category } from '../categories/category.entity.js';
import { Country } from '../countries/country.entity.js';
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { SavingsAccount } from '../savings/savings-account.entity.js';
import {
  type Remittance,
  REMITTANCE_ONLY_IN_INCOME,
} from '../transactions/remittance.js';
import { TransactionType } from '../transactions/transaction-type.js';
import { User } from '../users/user.entity.js';
import { RecurringFrequency } from './recurring-enums.js';

export const RECURRING_CATEGORY_KEY = 'FK_recurring_transactions_category';
export const RECURRING_COUNTRY_KEY = 'FK_recurring_transactions_country';
export const RECURRING_CARD_KEY = 'FK_recurring_transactions_credit_card';
export const RECURRING_REMITTANCE_CHECK =
  'CHK_recurring_transactions_remittance';
export const RECURRING_END_CHECK = 'CHK_recurring_transactions_end_date';

/**
 * An expense or income that repeats, such as a rent or a salary. It's only the
 * plan: `recordDue()` turns each of its dates into a transaction, and a change
 * here never touches the ones already recorded.
 */
@Entity('recurring_transactions')
@Index(['userId', 'name', 'id'])
@Index(['userId', 'nextDate'])
@Check('CHK_recurring_transactions_amount_positive', '"amount" > 0')
@Check(RECURRING_END_CHECK, '"end_date" >= "start_date"')
@Check(
  'CHK_recurring_transactions_payment',
  `num_nonnulls("credit_card_id", "account_id") <= 1 AND ("type" = 'expense' OR "credit_card_id" IS NULL)`,
)
@Check(
  'CHK_recurring_transactions_paused',
  'NOT ("is_paused" AND "next_date" IS NOT NULL)',
)
@Check(RECURRING_REMITTANCE_CHECK, REMITTANCE_ONLY_IN_INCOME)
export class RecurringTransaction implements Remittance {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** Never changes, because its category and its account depend on it. */
  @Column({
    type: 'enum',
    enum: TransactionType,
    enumName: 'transaction_type',
  })
  type!: TransactionType;

  /** The description of its transactions. In Spanish order, as categories. */
  @Column({ type: 'varchar', length: 100, collation: 'es-x-icu' })
  name!: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  @Column({ name: 'category_id', type: 'uuid', nullable: true })
  categoryId!: string | null;

  /**
   * As in `transactions`: with the owner and the type, and in the migration
   * `ON DELETE SET NULL (category_id)`.
   */
  @ManyToOne(() => Category, { onDelete: 'SET NULL' })
  @JoinColumn([
    {
      name: 'category_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: RECURRING_CATEGORY_KEY,
    },
    { name: 'user_id', referencedColumnName: 'userId' },
    { name: 'type', referencedColumnName: 'type' },
  ])
  category!: Category | null;

  /** The card that pays it. Without a card or an account, it's cash. */
  @Column({ name: 'credit_card_id', type: 'uuid', nullable: true })
  creditCardId!: string | null;

  /** With the owner too, and `ON DELETE SET NULL (credit_card_id)`. */
  @ManyToOne(() => CreditCard, { onDelete: 'SET NULL' })
  @JoinColumn([
    {
      name: 'credit_card_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: RECURRING_CARD_KEY,
    },
    { name: 'user_id', referencedColumnName: 'userId' },
  ])
  creditCard!: CreditCard | null;

  /** The account, of any kind, that pays the expense or gets the income. */
  @Column({ name: 'account_id', type: 'uuid', nullable: true })
  accountId!: string | null;

  @ManyToOne(() => SavingsAccount, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'account_id' })
  account!: SavingsAccount | null;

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
    foreignKeyConstraintName: RECURRING_COUNTRY_KEY,
  })
  country!: Country | null;

  @Column({
    name: 'remittance_channel',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  remittanceChannel!: string | null;

  @Column({
    type: 'enum',
    enum: RecurringFrequency,
    enumName: 'recurring_frequency',
  })
  frequency!: RecurringFrequency;

  /** Its first date. The day of the others comes from it. */
  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  /** Included. Null if it has no end. */
  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate!: string | null;

  @Column({ name: 'is_paused', type: 'boolean', default: false })
  isPaused!: boolean;

  /** The next one to record. Null if it's paused or it ended. */
  @Column({ name: 'next_date', type: 'date', nullable: true })
  nextDate!: string | null;

  /** The last one recorded, so that no change can record a day twice. */
  @Column({ name: 'last_date', type: 'date', nullable: true })
  lastDate!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
