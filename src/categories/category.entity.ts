import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { TransactionType } from '../transactions/transaction-type.js';
import { User } from '../users/user.entity.js';

export const CATEGORY_NAME_INDEX = 'UQ_categories_user_type_name';

/** A user's own label for expenses or for incomes. */
@Entity('categories')
// The target of the foreign key of `transactions`, which compares the three.
@Unique('UQ_categories_id_user_type', ['id', 'userId', 'type'])
// UNIQUE (user_id, type, lower(name)). TypeORM can't declare an expression, so
// it's written in the migration, and `synchronize: false` keeps it there.
@Index(CATEGORY_NAME_INDEX, { synchronize: false })
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** Never changes, because its transactions have the same one. */
  @Column({
    type: 'enum',
    enum: TransactionType,
    enumName: 'transaction_type',
  })
  type!: TransactionType;

  /** Spanish order, with accents, whatever the locale of the database. */
  @Column({ type: 'varchar', length: 50, collation: 'es-x-icu' })
  name!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
