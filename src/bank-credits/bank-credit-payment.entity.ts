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
import { BankCredit } from './bank-credit.entity.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';

/** It's never edited, only deleted. */
@Entity('bank_credit_payments')
@Index(['creditId', 'date', 'id'])
@Check('CHK_bank_credit_payments_amount_positive', '"amount" > 0')
@Check(
  'CHK_bank_credit_payments_parts',
  'LEAST("principal_amount", "insurance_amount", "late_interest_amount") >= 0 AND "principal_amount" + "insurance_amount" + COALESCE("late_interest_amount", 0) <= "amount"',
)
export class BankCreditPayment {
  /** UUID v7: it grows with time, so it orders the payments of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'credit_id', type: 'uuid' })
  creditId!: string;

  @ManyToOne(() => BankCredit, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'credit_id' })
  credit!: BankCredit;

  /** All that was paid. Wide, because a payoff can have a lot of interest. */
  @Column({ type: 'numeric', precision: 20, scale: 2 })
  amount!: string;

  /** The part that goes straight to the principal. */
  @Column({
    name: 'principal_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  principalAmount!: string;

  @Column({
    name: 'insurance_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  insuranceAmount!: string;

  /** What the bank really charged. Null if it's the one of the ledger. */
  @Column({
    name: 'late_interest_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  lateInterestAmount!: string | null;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** The withdrawal that paid it, if it was from a savings account. */
  @OneToOne(() => SavingsMovement, (movement) => movement.bankCreditPayment)
  savingsMovement?: Relation<SavingsMovement> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
