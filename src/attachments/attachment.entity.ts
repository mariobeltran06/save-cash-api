import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
} from 'typeorm';
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { CreditCardPayment } from '../credit-cards/credit-card-payment.entity.js';
import { LoanMovement } from '../loans/loan-movement.entity.js';
import { PawnPayment } from '../pawns/pawn-payment.entity.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';
import { Transaction } from '../transactions/transaction.entity.js';

/**
 * The receipt of a transaction, a movement of a loan or a savings account, or a
 * payment of a bank credit, a credit card or a pawn. When its owner goes away, even by a cascade, the row stays
 * with no owner: that marks a file to delete.
 */
@Entity('attachments')
@Index('IDX_attachments_ownerless', ['key'], {
  where:
    '"transaction_id" IS NULL AND "loan_movement_id" IS NULL AND "bank_credit_payment_id" IS NULL AND "credit_card_payment_id" IS NULL AND "pawn_payment_id" IS NULL AND "savings_movement_id" IS NULL',
})
@Check(
  'CHK_attachments_one_owner',
  'num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "savings_movement_id") <= 1',
)
export class Attachment {
  /** Where the file is in the storage. Random, never the user's file name. */
  @PrimaryColumn({ type: 'varchar', length: 100 })
  key!: string;

  @Column({
    name: 'transaction_id',
    type: 'uuid',
    nullable: true,
  })
  transactionId!: string | null;

  @OneToOne(() => Transaction, (transaction) => transaction.attachment, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'transaction_id' })
  transaction!: Transaction | null;

  @Column({
    name: 'loan_movement_id',
    type: 'uuid',
    nullable: true,
  })
  loanMovementId!: string | null;

  @OneToOne(() => LoanMovement, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'loan_movement_id' })
  loanMovement!: LoanMovement | null;

  @Column({
    name: 'bank_credit_payment_id',
    type: 'uuid',
    nullable: true,
  })
  bankCreditPaymentId!: string | null;

  @OneToOne(() => BankCreditPayment, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'bank_credit_payment_id' })
  bankCreditPayment!: BankCreditPayment | null;

  @Column({
    name: 'credit_card_payment_id',
    type: 'uuid',
    nullable: true,
  })
  creditCardPaymentId!: string | null;

  @OneToOne(() => CreditCardPayment, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'credit_card_payment_id' })
  creditCardPayment!: CreditCardPayment | null;

  @Column({ name: 'pawn_payment_id', type: 'uuid', nullable: true })
  pawnPaymentId!: string | null;

  @OneToOne(() => PawnPayment, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'pawn_payment_id' })
  pawnPayment!: PawnPayment | null;

  @Column({ name: 'savings_movement_id', type: 'uuid', nullable: true })
  savingsMovementId!: string | null;

  @OneToOne(() => SavingsMovement, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'savings_movement_id' })
  savingsMovement!: SavingsMovement | null;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  /** Detected from the bytes, not the one that the client declared. */
  @Column({ name: 'content_type', type: 'varchar', length: 50 })
  contentType!: string;

  /** In bytes. */
  @Column({ type: 'integer' })
  size!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
