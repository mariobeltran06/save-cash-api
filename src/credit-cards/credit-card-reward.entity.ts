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
import { RewardAction, RewardType } from './card-enums.js';
import { CreditCard } from './credit-card.entity.js';

/**
 * Cashback, points or miles that a card earned or used. They aren't money of the
 * balance until the user gets it, as an income. Never edited, only deleted.
 */
@Entity('credit_card_rewards')
@Index(['cardId', 'date', 'id'])
@Check('CHK_credit_card_rewards_amount_positive', '"amount" > 0')
export class CreditCardReward {
  /** UUID v7: it grows with time, so it orders the rewards of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'card_id', type: 'uuid' })
  cardId!: string;

  @ManyToOne(() => CreditCard, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'card_id' })
  card!: CreditCard;

  @Column({ type: 'enum', enum: RewardType, enumName: 'card_reward_type' })
  type!: RewardType;

  @Column({ type: 'enum', enum: RewardAction, enumName: 'card_reward_action' })
  action!: RewardAction;

  /** Dollars, points or miles, always positive: `action` gives the sign. */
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
