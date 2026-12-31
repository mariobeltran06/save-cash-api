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
import { LoanMovementType } from './loan-enums.js';
import { Loan } from './loan.entity.js';

/** What changes a debt after it starts. It's never edited, only deleted. */
@Entity('loan_movements')
@Index(['loanId', 'date', 'id'])
@Check('CHK_loan_movements_amount_positive', '"amount" > 0')
export class LoanMovement {
  /** UUID v7: it grows with time, so it orders the movements of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'loan_id', type: 'uuid' })
  loanId!: string;

  @ManyToOne(() => Loan, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'loan_id' })
  loan!: Loan;

  @Column({
    type: 'enum',
    enum: LoanMovementType,
    enumName: 'loan_movement_type',
  })
  type!: LoanMovementType;

  /** Always positive: `type` says whether the debt grows or shrinks. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** How much a payment went over the installment agreed at that time. */
  @Column({
    name: 'extra_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  extraAmount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
