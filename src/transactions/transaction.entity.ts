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
import { CreditCard } from '../credit-cards/credit-card.entity.js';
import { User } from '../users/user.entity.js';
import { TransactionType } from './transaction-type.js';

export const TRANSACTION_CATEGORY_KEY = 'FK_transactions_category';
export const TRANSACTION_CARD_KEY = 'FK_transactions_credit_card';

/** Money that a user spent or received. */
@Entity('transactions')
@Index(['userId', 'date', 'id'])
@Index(['userId', 'categoryId', 'date', 'id'])
@Index(['userId', 'creditCardId', 'date', 'id'])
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

  /** What it was paid with, or refunded to. Null if it wasn't a credit card. */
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

  /** Always positive: `type` gives the sign. A string, to keep it exact. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** The receipt. `Relation`, because the two entities import each other. */
  @OneToOne(() => Attachment, (attachment) => attachment.transaction)
  attachment!: Relation<Attachment> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
