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
import { PawnStatus } from './pawn-status.js';

export const PAWN_DUE_DATE_CHECK = 'CHK_pawns_due_date_after_date';

/** An item left at a pawnshop in exchange for money. */
@Entity('pawns')
@Index(['userId', 'date', 'id'])
@Check('CHK_pawns_amount_positive', '"amount" > 0')
@Check(PAWN_DUE_DATE_CHECK, '"due_date" >= "date"')
@Check(
  'CHK_pawns_closed',
  `num_nonnulls("closed_on", "closed_at") = CASE "status" WHEN 'active' THEN 0 ELSE 2 END`,
)
export class Pawn {
  /** UUID v7: it grows with time, so it orders the pawns of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'varchar', length: 100 })
  item!: string;

  @Column({ name: 'pawn_shop', type: 'varchar', length: 100, nullable: true })
  pawnShop!: string | null;

  /** What the pawnshop gave for the item. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** A monthly percentage of the principal that is owed. */
  @Column({
    name: 'interest_rate',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: 0,
  })
  interestRate!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  /** The last day to get the item back. Nothing happens by itself after it. */
  @Column({ name: 'due_date', type: 'date' })
  dueDate!: string;

  @Column({
    type: 'enum',
    enum: PawnStatus,
    enumName: 'pawn_status',
    default: PawnStatus.Active,
  })
  status!: PawnStatus;

  /** The user's day on which the item was redeemed or given up. */
  @Column({ name: 'closed_on', type: 'date', nullable: true })
  closedOn!: string | null;

  /** When that was recorded: 3 months later, the pawn can't change. */
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt!: Date | null;

  /** The user's choice. Even so, a redeemed pawn never counts. */
  @Column({ name: 'affects_balance', type: 'boolean', default: true })
  affectsBalance!: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
