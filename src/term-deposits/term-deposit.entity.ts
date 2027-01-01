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
import { Bank } from '../banks/bank.entity.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';
import { User } from '../users/user.entity.js';
import { DepositTermUnit, InterestPayment } from './deposit-enums.js';

export const DEPOSIT_BANK_KEY = 'FK_term_deposits_bank';

/** Money that the user leaves in a bank until a date, at a fixed rate. */
@Entity('term_deposits')
@Index(['userId', 'date', 'id'])
@Check('CHK_term_deposits_amount_positive', '"amount" > 0')
@Check('CHK_term_deposits_due_date', '"term" > 0 AND "due_date" > "date"')
@Check(
  'CHK_term_deposits_withdrawal',
  `num_nonnulls("withdrawn_on", "withdrawn_amount", "withdrawn_at") IN (0, 3) AND "withdrawn_on" >= "date" AND "withdrawn_amount" > 0`,
)
export class TermDeposit {
  /** UUID v7: it grows with time, so it orders the deposits of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'bank_id', type: 'varchar', length: 50 })
  bankId!: string;

  @ManyToOne(() => Bank)
  @JoinColumn({ name: 'bank_id', foreignKeyConstraintName: DEPOSIT_BANK_KEY })
  bank!: Bank;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** A yearly percentage. */
  @Column({ name: 'interest_rate', type: 'numeric', precision: 5, scale: 2 })
  interestRate!: string;

  @Column({
    name: 'interest_payment',
    type: 'enum',
    enum: InterestPayment,
    enumName: 'deposit_interest_payment',
    default: InterestPayment.AtMaturity,
  })
  interestPayment!: InterestPayment;

  @Column({ type: 'smallint' })
  term!: number;

  @Column({
    name: 'term_unit',
    type: 'enum',
    enum: DepositTermUnit,
    enumName: 'deposit_term_unit',
    default: DepositTermUnit.Days,
  })
  termUnit!: DepositTermUnit;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  /** Always `date` plus the term: it changes with them. */
  @Column({ name: 'due_date', type: 'date' })
  dueDate!: string;

  /**
   * The user had it before using the app, so opening it takes nothing from the
   * balance. Withdrawing it does add to it, as with the savings accounts.
   */
  @Column({ name: 'is_preexisting', type: 'boolean', default: false })
  isPreexisting!: boolean;

  /** The user's day on which the bank gave the money back. */
  @Column({ name: 'withdrawn_on', type: 'date', nullable: true })
  withdrawnOn!: string | null;

  /** All that the bank gave that day, with the interest. */
  @Column({
    name: 'withdrawn_amount',
    type: 'numeric',
    precision: 20,
    scale: 2,
    nullable: true,
  })
  withdrawnAmount!: string | null;

  /** When that was recorded: 3 months later, it can't be undone. */
  @Column({ name: 'withdrawn_at', type: 'timestamptz', nullable: true })
  withdrawnAt!: Date | null;

  /** The deposit that this one renews: its withdrawal paid for this one. */
  @Column({ name: 'renewed_from_id', type: 'uuid', nullable: true })
  renewedFromId!: string | null;

  // With no action on delete: the newest one has to go first.
  @OneToOne(() => TermDeposit, (deposit) => deposit.renewal)
  @JoinColumn({ name: 'renewed_from_id' })
  renewedFrom!: Relation<TermDeposit> | null;

  /** The deposit that renewed this one. */
  @OneToOne(() => TermDeposit, (deposit) => deposit.renewedFrom)
  renewal?: Relation<TermDeposit> | null;

  /** The withdrawal that opened it, if it was from a savings account. */
  @OneToOne(() => SavingsMovement, (movement) => movement.termDeposit)
  savingsMovement?: Relation<SavingsMovement> | null;

  /** What it gave back, if it went to a savings account. */
  @OneToOne(() => SavingsMovement, (movement) => movement.termDepositPayout)
  payoutMovement?: Relation<SavingsMovement> | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
