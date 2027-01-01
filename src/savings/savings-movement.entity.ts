import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { SavingsAccount } from './savings-account.entity.js';
import { SavingsMovementType } from './savings-enums.js';

/** Money in or out of an account. It's never edited, only deleted. */
@Entity('savings_movements')
@Index(['accountId', 'date', 'id'])
@Check('CHK_savings_movements_amount_positive', '"amount" > 0')
export class SavingsMovement {
  /** UUID v7: it grows with time, so it orders the movements of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @ManyToOne(() => SavingsAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'account_id' })
  account!: SavingsAccount;

  @Column({
    type: 'enum',
    enum: SavingsMovementType,
    enumName: 'savings_movement_type',
  })
  type!: SavingsMovementType;

  /** Always positive: `type` gives the sign. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
