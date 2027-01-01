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
import { InterestPeriod } from '../loans/loan-enums.js';
import { User } from '../users/user.entity.js';
import { SavingsAccountStatus } from './savings-enums.js';

export const SAVINGS_BANK_KEY = 'FK_savings_accounts_bank';
export const SAVINGS_INTEREST_CHECK = 'CHK_savings_accounts_interest_period';

/**
 * An account of the user in a bank. What it has is always summed from
 * `initial_balance` and its movements. Never keep the full number here.
 */
@Entity('savings_accounts')
@Index(['userId', 'date', 'id'])
@Check('CHK_savings_accounts_initial_balance', '"initial_balance" >= 0')
@Check('CHK_savings_accounts_goal_positive', '"goal_amount" > 0')
@Check(
  SAVINGS_INTEREST_CHECK,
  '"interest_rate" IS NULL OR "interest_period" IS NOT NULL',
)
export class SavingsAccount {
  /** UUID v7: it grows with time, so it orders the accounts of one day. */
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
  @JoinColumn({ name: 'bank_id', foreignKeyConstraintName: SAVINGS_BANK_KEY })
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

  /** What it had on `date`. It never counts in the balance of the month. */
  @Column({
    name: 'initial_balance',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  initialBalance!: string;

  /**
   * The percentage that the bank pays for each `interestPeriod`. Only for an
   * estimate: what it really paid are movements.
   */
  @Column({
    name: 'interest_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  interestRate!: string | null;

  @Column({
    name: 'interest_period',
    type: 'enum',
    enum: InterestPeriod,
    enumName: 'interest_period',
    nullable: true,
  })
  interestPeriod!: InterestPeriod | null;

  /** What the user wants to have in the account. */
  @Column({
    name: 'goal_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  goalAmount!: string | null;

  /** The user's calendar day (`YYYY-MM-DD`) since the account is tracked. */
  @Column({ type: 'date' })
  date!: string;

  @Column({
    type: 'enum',
    enum: SavingsAccountStatus,
    enumName: 'savings_account_status',
    default: SavingsAccountStatus.Active,
  })
  status!: SavingsAccountStatus;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
