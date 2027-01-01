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
import { BankCreditPayment } from '../bank-credits/bank-credit-payment.entity.js';
import { CreditCardPayment } from '../credit-cards/credit-card-payment.entity.js';
import { InvestmentMovement } from '../investments/investment-movement.entity.js';
import { LoanMovement } from '../loans/loan-movement.entity.js';
import { PawnPayment } from '../pawns/pawn-payment.entity.js';
import { TermDeposit } from '../term-deposits/term-deposit.entity.js';
import { Transaction } from '../transactions/transaction.entity.js';
import { SavingsAccount } from './savings-account.entity.js';
import { SavingsMovementType } from './savings-enums.js';

/**
 * Money in or out of an account. The user never edits one, only deletes it. A
 * withdrawal that paid for something has its id, and changes only with it. So
 * do the deposits of an income, and of what a term deposit or an investment gave
 * back.
 */
@Entity('savings_movements')
@Index(['accountId', 'date', 'id'])
@Check('CHK_savings_movements_amount_positive', '"amount" > 0')
@Check(
  'CHK_savings_movements_paid',
  `num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "term_deposit_id", "investment_movement_id") <= CASE "type" WHEN 'withdrawal' THEN 1 WHEN 'deposit' THEN LEAST(1, num_nonnulls("transaction_id", "investment_movement_id")) ELSE 0 END`,
)
@Check(
  'CHK_savings_movements_payout',
  `"type" = 'deposit' OR "term_deposit_payout_id" IS NULL`,
)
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

  /** Always positive: `type` gives the sign. Wide, as the payments. */
  @Column({ type: 'numeric', precision: 20, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @Column({ name: 'transaction_id', type: 'uuid', nullable: true })
  transactionId!: string | null;

  @OneToOne(() => Transaction, (transaction) => transaction.savingsMovement, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'transaction_id' })
  transaction!: Relation<Transaction> | null;

  @Column({ name: 'loan_movement_id', type: 'uuid', nullable: true })
  loanMovementId!: string | null;

  @OneToOne(
    () => LoanMovement,
    (loanMovement) => loanMovement.savingsMovement,
    {
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'loan_movement_id' })
  loanMovement!: Relation<LoanMovement> | null;

  @Column({ name: 'bank_credit_payment_id', type: 'uuid', nullable: true })
  bankCreditPaymentId!: string | null;

  @OneToOne(
    () => BankCreditPayment,
    (bankCreditPayment) => bankCreditPayment.savingsMovement,
    {
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'bank_credit_payment_id' })
  bankCreditPayment!: Relation<BankCreditPayment> | null;

  @Column({ name: 'credit_card_payment_id', type: 'uuid', nullable: true })
  creditCardPaymentId!: string | null;

  @OneToOne(
    () => CreditCardPayment,
    (creditCardPayment) => creditCardPayment.savingsMovement,
    {
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'credit_card_payment_id' })
  creditCardPayment!: Relation<CreditCardPayment> | null;

  @Column({ name: 'pawn_payment_id', type: 'uuid', nullable: true })
  pawnPaymentId!: string | null;

  @OneToOne(() => PawnPayment, (pawnPayment) => pawnPayment.savingsMovement, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'pawn_payment_id' })
  pawnPayment!: Relation<PawnPayment> | null;

  @Column({ name: 'term_deposit_id', type: 'uuid', nullable: true })
  termDepositId!: string | null;

  @OneToOne(() => TermDeposit, (deposit) => deposit.savingsMovement, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'term_deposit_id' })
  termDeposit!: Relation<TermDeposit> | null;

  /** The term deposit that gave this money back. */
  @Column({ name: 'term_deposit_payout_id', type: 'uuid', nullable: true })
  termDepositPayoutId!: string | null;

  @OneToOne(() => TermDeposit, (deposit) => deposit.payoutMovement, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'term_deposit_payout_id' })
  termDepositPayout!: Relation<TermDeposit> | null;

  /** Money put in an investment, or in a deposit, taken out of it. */
  @Column({ name: 'investment_movement_id', type: 'uuid', nullable: true })
  investmentMovementId!: string | null;

  @OneToOne(() => InvestmentMovement, (movement) => movement.savingsMovement, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'investment_movement_id' })
  investmentMovement!: Relation<InvestmentMovement> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
