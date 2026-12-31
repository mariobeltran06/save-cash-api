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

export enum TransactionType {
  Expense = 'expense',
  Income = 'income',
}

/** Money that a user spent or received. */
@Entity('transactions')
@Index(['userId', 'date', 'id'])
@Check('CHK_transactions_amount_positive', '"amount" > 0')
export class Transaction {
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

  /** Always positive: `type` gives the sign. A string, to keep it exact. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
