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
import { SavingsAccount } from './savings-account.entity.js';

/**
 * Something that the user saves for in an account. How much it has is never
 * kept: the money of the account fills its active goals in order.
 */
@Entity('savings_goals')
@Index(['accountId', 'createdAt', 'id'])
@Check('CHK_savings_goals_amount_positive', '"amount" > 0')
export class SavingsGoal {
  /** UUID v7: it grows with time, so the older goal of one date goes first. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @ManyToOne(() => SavingsAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'account_id' })
  account!: SavingsAccount;

  @Column({ type: 'varchar', length: 50 })
  name!: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`) to reach it, if there is one. */
  @Column({ name: 'target_date', type: 'date', nullable: true })
  targetDate!: string | null;

  /** When the user said that it was done. Since then it takes no money. */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
