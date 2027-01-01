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
import { SavingsMovement } from '../savings/savings-movement.entity.js';
import { InvestmentMovementType } from './investment-enums.js';
import { Investment } from './investment.entity.js';

/**
 * Money in or out of an investment. The gain isn't stored: `replay()` works it
 * out, because a movement of the past changes the ones after it.
 */
@Entity('investment_movements')
@Index(['investmentId', 'date', 'id'])
@Index('UQ_investment_movements_opening', ['investmentId'], {
  unique: true,
  where: '"is_opening"',
})
@Check(
  'CHK_investment_movements_amount',
  // Only a total loss takes out nothing.
  `CASE "type" WHEN 'contribution' THEN "amount" > 0 AND "total_value" IS NULL ELSE "total_value" IS NOT NULL AND "amount" <= "total_value" AND ("amount" > 0 OR "total_value" = 0) AND "amount" >= 0 END`,
)
@Check(
  'CHK_investment_movements_opening',
  `"type" = 'contribution' OR NOT "is_opening"`,
)
export class InvestmentMovement {
  /** UUID v7: it grows with time, so it orders the movements of one day. */
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ name: 'investment_id', type: 'uuid' })
  investmentId!: string;

  @ManyToOne(() => Investment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'investment_id' })
  investment!: Investment;

  @Column({
    type: 'enum',
    enum: InvestmentMovementType,
    enumName: 'investment_movement_type',
  })
  type!: InvestmentMovementType;

  /** The first contribution. It changes and goes away with the investment. */
  @Column({ name: 'is_opening', type: 'boolean', default: false })
  isOpening!: boolean;

  /** Never negative: `type` gives the sign. */
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  /** In a withdrawal, what it was all worth just before, by the user. */
  @Column({
    name: 'total_value',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  totalValue!: string | null;

  /** The user's calendar day (`YYYY-MM-DD`), with no time or zone. */
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description!: string | null;

  /** In the account that the money came from or went to, if there was one. */
  @OneToOne(() => SavingsMovement, (movement) => movement.investmentMovement)
  savingsMovement?: Relation<SavingsMovement> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
