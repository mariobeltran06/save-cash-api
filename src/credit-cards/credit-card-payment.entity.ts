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
import { CardPaymentMethod, CardPaymentType } from './card-enums.js';
import { CreditCard } from './credit-card.entity.js';
import { SavingsMovement } from '../savings/savings-movement.entity.js';

/** Money that the user paid to a card. It's never edited, only deleted. */
@Entity('credit_card_payments')
@Index(['cardId', 'date', 'id'])
@Check('CHK_credit_card_payments_amount_positive', '"amount" > 0')
export class CreditCardPayment {
  /** UUID v7: it grows with time, so it orders the payments of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'card_id', type: 'uuid' })
  cardId!: string;

  @ManyToOne(() => CreditCard, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'card_id' })
  card!: CreditCard;

  @Column({
    type: 'enum',
    enum: CardPaymentType,
    enumName: 'credit_card_payment_type',
  })
  type!: CardPaymentType;

  @Column({
    name: 'payment_method',
    type: 'enum',
    enum: CardPaymentMethod,
    enumName: 'credit_card_payment_method',
    default: CardPaymentMethod.Cash,
  })
  paymentMethod!: CardPaymentMethod;

  /** Wide, because a total can be more than one purchase. */
  @Column({ type: 'numeric', precision: 20, scale: 2 })
  amount!: string;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** The withdrawal that paid it, if it was from a savings account. */
  @OneToOne(() => SavingsMovement, (movement) => movement.creditCardPayment)
  savingsMovement?: Relation<SavingsMovement> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
