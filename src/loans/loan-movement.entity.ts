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

export const LOAN_PRINCIPAL_CHECK = 'CHK_loan_movements_principal';

/** What changes a debt after it starts. It's never edited, only deleted. */
@Entity('loan_movements')
@Index(['loanId', 'date', 'id'])
@Check('CHK_loan_movements_amount_positive', '"amount" > 0')
@Check(
  LOAN_PRINCIPAL_CHECK,
  `"principal_amount" BETWEEN 0 AND CASE "type" WHEN 'payment' THEN "amount" ELSE 0 END`,
)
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

  /** The part of a payment that goes straight to the principal. */
  @Column({
    name: 'principal_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  principalAmount!: string;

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
