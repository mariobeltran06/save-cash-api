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
} from 'typeorm';
import { Pawn } from './pawn.entity.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';

/** Money paid to a pawnshop. It's never edited, only deleted. */
@Entity('pawn_payments')
@Index(['pawnId', 'date', 'id'])
@Check('CHK_pawn_payments_amount_positive', '"amount" > 0')
export class PawnPayment {
  /** UUID v7: it grows with time, so it orders the payments of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'pawn_id', type: 'uuid' })
  pawnId!: string;

  @ManyToOne(() => Pawn, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pawn_id' })
  pawn!: Pawn;

  /** The payment that got the item back. It goes away if the pawn reopens. */
  @Column({ name: 'is_redemption', type: 'boolean', default: false })
  isRedemption!: boolean;

  /** Wide, because the interest can make it more than what was lent. */
  @Column({ type: 'numeric', precision: 20, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** The withdrawal that paid it, if it was from a savings account. */
  @OneToOne(() => SavingsMovement, (movement) => movement.pawnPayment)
  savingsMovement?: Relation<SavingsMovement> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
