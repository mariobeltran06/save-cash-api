import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Category } from '../categories/category.entity.js';

/**
 * The monthly limit of a category from `month` on, until the next row of the
 * same category. So changing a limit leaves the months before as they were.
 */
@Entity('budgets')
@Check('CHK_budgets_amount_positive', '"amount" > 0')
@Check('CHK_budgets_month_first_day', 'EXTRACT(DAY FROM "month") = 1')
export class Budget {
  /** Only of expenses, and its owner is the owner of the budget. */
  @PrimaryColumn({ name: 'category_id', type: 'uuid' })
  categoryId!: string;

  @ManyToOne(() => Category, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'category_id' })
  category!: Category;

  /** The first day of the month (`YYYY-MM-01`). */
  @PrimaryColumn({ type: 'date' })
  month!: string;

  /** Null when the user removed the limit from that month on. */
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  amount!: string | null;
}
